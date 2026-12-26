import { Kafka } from "kafkajs";
import nodemailer from "nodemailer";
import { setTimeout as sleep } from "node:timers/promises";
import { query, env, login } from "../lib.js";
const kafka = new Kafka({ clientId: "rentals", brokers: ["kafka:9092"] }),
  topic = "rentals.status",
  producer = kafka.producer(),
  consumer = kafka.consumer({ groupId: "customer-inbox" });
const mail = env.SMTP_URL && nodemailer.createTransport(env.SMTP_URL);
async function worker() {
  const manager = kafka.admin();
  await manager.connect();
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
      if (mail)
        for (const e of await query(
          "select i.*,u.email from inbox i join users u on u.id=i.customer where not emailed order by i.id limit 20",
        )) {
          await mail.sendMail({
            from: env.MAIL_FROM,
            to: e.email,
            subject: "SSS Cars • Booking update",
            text:
              "Booking " +
              e.booking +
              " is now " +
              e.status +
              ". Sign in to view your trip.",
          });
          await query("update inbox set emailed=true where id=$1", [e.id]);
        }
    } catch (e) {
      console.error(e.message);
    }
    await sleep(1000);
  }
}
export default (app) => {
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
