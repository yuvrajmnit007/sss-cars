import { query, tx, admin, check, login, dates, expire } from "../lib.js";
import { live } from "./live.js";
import { estimate } from "../web/rates.js";
async function sendChat(user, id, body) {
  return tx(async (c) => {
    const [b] = await query(
      "select status from bookings where id=$1 and (customer=$2 or $3) for update",
      [id, user.id, user.admin],
      c,
    );
    check(b, "Unknown request", 404);
    check(
      ["requested", "approved", "active", "paid"].includes(b.status),
      "This conversation has closed",
      409,
    );
    return (
      await query(
        "insert into chat(booking,sender,body) values($1,$2,$3) returning id,body,created,true as mine",
        [id, user.id, message(body)],
        c,
      )
    )[0];
  });
}
const message = (value) => {
  check(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 1500,
    "Enter a message up to 1500 characters",
  );
  return value.trim();
};
async function free(c, car, start, end) {
  const rows = await query(
    `select n from cars cross join lateral generate_series(1,units) n
 where id=$1 and state='available' and not exists(
 select 1 from bookings where car=$1 and unit=n and status in ('paid','approved','active')
 and tstzrange(start_at,end_at)&&tstzrange($2,$3)) order by n`,
    [car, start, end],
    c,
  );
  return rows.map((x) => x.n);
}
async function owned(r, c) {
  const [b] = await query(
    "select id,status,customer from bookings where id=$1 and (customer=$2 or $3)",
    [r.params.id, r.user.id, r.user.admin],
    c,
  );
  check(b, "Unknown request", 404);
  return b;
}
const summary = `select b.id,b.car,b.start_at,b.end_at,b.status,b.rent,b.breakdown,b.handed_at,b.notes,b.requested_at,b.unit,b.phone,c.name,c.images[1] as image,u.email,u.name as driver,
 (select count(*)::int from documents d where d.booking=b.id) as docs,
 (select count(*)::int from chat m where m.booking=b.id and m.sender<>$1 and not seen) as unread,
 (select body from chat m where m.booking=b.id order by id desc limit 1) as preview
 from bookings b join cars c on b.car=c.id join users u on b.customer=u.id
 where b.customer=$1 or $2 order by (b.status='requested') desc,b.requested_at desc`;
export default async (app) => {
  setInterval(() => expire().catch(console.error), 15000);
  app.use("/api/bookings", (r, s, next) => {
    login(r);
    next();
  });
  await live(app, sendChat);
  app.get("/api/bookings", async (r, s) =>
    s.json(await query(summary, [r.user.id, r.user.admin])),
  );
  app.get("/api/bookings/counts", async (r, s) => {
    s.json(
      (
        await query(
          `select count(*) filter(where status='requested' or exists(select from chat where booking=b.id and sender<>$1 and not seen))::int as attention,
 count(*) filter(where exists(select from chat where booking=b.id and sender<>$1 and not seen))::int as unread
 from bookings b where customer=$1 or $2`,
          [r.user.id, r.user.admin],
        )
      )[0],
    );
  });
  app.post("/api/bookings", async (r, s) => {
    check(!r.user.admin, "Use a customer account", 403);
    const { car, start, end, quantity = 1 } = r.body,
      days = dates(r.body),
      body = message(r.body.message);
    const phone = String(r.body.phone || "").replace(/[ ()-]/g, "");
    check(
      /^(?:\+91)?[6-9]\d{9}$/.test(phone),
      "Enter a valid Indian mobile number",
    );
    check(
      Number.isInteger(quantity) && quantity >= 1 && quantity <= 50,
      "Invalid quantity",
    );
    s.json(
      await tx(async (c) => {
        const [vehicle] = await query(
          "select * from cars where id=$1 and state='available' for update",
          [car],
          c,
        );
        check(vehicle, "Car unavailable", 409);
        const units = await free(c, car, start, end);
        const quote = estimate(vehicle, start, end);
        const [open] = await query(
          "select count(*)::int as total from bookings where customer=$1 and car=$2 and status='requested' and tstzrange(start_at,end_at)&&tstzrange($3,$4)",
          [r.user.id, car, start, end],
          c,
        );
        check(
          units.length >= quantity + open.total,
          "Not enough cars for this time. Check existing requests or change dates.",
          409,
        );
        const requests = [];
        for (let i = 0; i < quantity; i++) {
          const [b] = await query(
            "insert into bookings(customer,car,start_at,end_at,rent,phone,unit,status,breakdown) values($1,$2,$3,$4,$5,$6,$7,'requested',$8) returning id,status",
            [
              r.user.id,
              car,
              start,
              end,
              quote.total,
              "+91" + phone.slice(-10),
              units[i],
              JSON.stringify(quote.parts),
            ],
            c,
          );
          await query(
            "insert into chat(booking,sender,body,introduction) values($1,$2,$3,true)",
            [b.id, r.user.id, body],
            c,
          );
          requests.push(b);
        }
        return requests;
      }),
    );
  });
  app.get("/api/bookings/:id/chat", async (r, s) => {
    await owned(r);
    s.json(
      await query(
        `select id,body,created,sender=$2 as mine from chat where booking=$1 order by id`,
        [r.params.id, r.user.id],
      ),
    );
  });
  app.post("/api/bookings/:id/chat", async (r, s) => {
    const b = await owned(r);
    if (r.body.read)
      await query(
        "update chat set seen=true where booking=$1 and sender<>$2 and id<=$3",
        [b.id, r.user.id, r.body.read],
      );
    else await sendChat(r.user, b.id, r.body.message);
    s.json({});
  });
  app.post("/api/bookings/:id", async (r, s) => {
    const { action, originals, notes = "" } = r.body;
    if (action !== "cancel") admin(r);
    s.json(
      await tx(async (c) => {
        await owned(r, c);
        const [b] = await query(
          "select * from bookings where id=$1 for update",
          [r.params.id],
          c,
        );
        const transitions = {
          cancel: ["cancelled", "requested", "approved", "paid"],
          approve: ["approved", "requested", "paid"],
          reject: ["rejected", "requested", "paid"],
          handover: ["active", "approved"],
          complete: ["completed", "active"],
        };
        const [status, ...from] = Object.hasOwn(transitions, action)
          ? transitions[action]
          : [];
        check(
          from.includes(b.status),
          "Request already processed or action unavailable",
          409,
        );
        let unit = b.unit;
        if (action === "approve") {
          check(+b.end_at > Date.now(), "Requested period has ended", 409);
          check(
            (
              await query(
                "select kind from documents where booking=$1",
                [b.id],
                c,
              )
            ).length === 2,
            "Wait for licence and ID uploads",
            409,
          );
          const [vehicle] = await query(
            "select * from cars where id=$1 and state='available' for update",
            [b.car],
            c,
          );
          check(vehicle, "Car unavailable", 409);
          if (b.status === "requested")
            [unit] = await free(c, b.car, b.start_at, b.end_at);
          check(
            unit,
            "All vehicles booked for this slot. Discuss another time in chat.",
            409,
          );
        }
        if (action === "handover") {
          check(originals === true, "Check both original documents first");
          const now = Date.now(),
            opens = +b.start_at - 900000;
          check(
            now >= opens,
            "Handover opens " +
              new Date(opens).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              }) +
              " IST",
            409,
          );
          check(
            now < +b.end_at,
            "Return time has passed. Create a new booking.",
            409,
          );
          await query("select id from cars where id=$1 for update", [b.car], c);
          const [prior] = await query(
            "select 1 from bookings where car=$1 and unit=$2 and id<>$3 and (status='active' or (status in ('paid','approved') and tstzrange(start_at,end_at)&&tstzrange(now(),$4)))",
            [b.car, b.unit, b.id, b.end_at],
            c,
          );
          check(
            !prior,
            "This vehicle has a prior booking. Record its return before handover.",
            409,
          );
          await query(
            "update bookings set handed_at=now(),start_at=least(start_at,now()) where id=$1",
            [b.id],
            c,
          );
        }
        check(typeof notes === "string" && notes.length < 500);
        if (action === "complete" || action === "reject")
          check(notes.trim(), "Provide inspection or rejection notes");
        return (
          await query(
            "update bookings set status=$2,notes=$3,unit=$4 where id=$1 returning id,status,unit",
            [b.id, status, notes, unit],
            c,
          )
        )[0];
      }),
    );
  });
};
