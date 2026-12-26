import { Kafka } from "kafkajs";
import nodemailer from "nodemailer";
import { setTimeout as sleep } from "node:timers/promises";
import { query, env, login } from "../lib.js";
const kafka = new Kafka({ clientId: "rentals", brokers: ["kafka:9092"] }),
  topic = "rentals.status",
  producer = kafka.producer(),
  consumer = kafka.consumer({ groupId: "customer-inbox" });
const mail = env.SMTP_URL && nodemailer.createTransport(env.SMTP_URL);
let ready = false;
consumer.on(consumer.events.GROUP_JOIN, () => {
  ready = true;
});
consumer.on(consumer.events.CRASH, () => {
  ready = false;
});
async function worker() {
  const manager = kafka.admin();
  await manager.connect();
  if (!(await manager.listTopics()).includes(topic))
    await manager.createTopics({
      topics: [{ topic, numPartitions: 3, replicationFactor: 1 }],
    });
  await manager.disconnect();
  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      const e = JSON.parse(message.value);
      await query(
        "insert into inbox(id,booking,customer,status,created) values($1,$2,$3,$4,$5) on conflict do nothing",
        [e.id, e.booking, e.customer, e.status, e.created],
      );
    },
  });
  while (true) {
    try {
      for (const e of await query(
        "select * from outbox where not sent order by id limit 100",
      )) {
        await producer.send({
          topic,
          messages: [{ key: e.booking, value: JSON.stringify(e) }],
        });
        await query("update outbox set sent=true where id=$1", [e.id]);
      }
      for (const channel of ["sms", "email"]) {
        if (channel === "sms" ? !(env.SMS_URL && env.SMS_TOKEN) : !mail)
          continue;
        const flag = channel === "sms" ? "sms_sent" : "emailed";
        const attempt = channel + "_attempt";
        const batch =
          await query(`update inbox set ${attempt}=now() where id in (
        select id from inbox where not ${flag} and created>now()-interval '24 hours'
        and (${attempt} is null or ${attempt}<now()-interval '10 minutes')
        order by id limit 5 for update skip locked) returning *`);
        for (const e of batch) {
          const [u] = await query("select phone,email from users where id=$1", [
            e.customer,
          ]);
          const text =
            "SSS Cars booking " +
            e.booking.slice(0, 8) +
            " is now " +
            e.status +
            ". Sign in to view your trip.";
          try {
            if (channel === "email")
              await mail.sendMail({
                from: env.MAIL_FROM,
                to: u.email,
                subject: "SSS Cars • Booking update",
                text,
              });
            else if (u.phone) {
              const response = await fetch(env.SMS_URL, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: "Bearer " + env.SMS_TOKEN,
                },
                body: JSON.stringify({ to: u.phone, text, eventId: e.id }),
                signal: AbortSignal.timeout(5000),
              });
              if (!response.ok) throw Error("SMS delivery failed");
            }
            await query(`update inbox set ${flag}=true where id=$1`, [e.id]);
          } catch {
            console.error(channel, "delivery failed", e.id);
          }
        }
      }
    } catch (e) {
      console.error(e.message);
    }
    await sleep(1000);
  }
}
export default (app) => {
  app.get("/ready", (r, s) => s.status(ready ? 200 : 503).json({ ready }));
  app.locals.shutdown = async () => {
    ready = false;
    await consumer.disconnect();
    await producer.disconnect();
  };
  worker().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
  app.get("/api/notifications", async (r, s) => {
    login(r);
    s.json(
      await query(
        "select * from inbox where customer=$1 order by id desc limit 20",
        [r.user.id],
      ),
    );
  });
};
