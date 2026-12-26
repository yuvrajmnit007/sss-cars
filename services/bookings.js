import { query, tx, admin, check, login, dates, expire } from "../lib.js";
export default (app) => {
  setInterval(() => expire().catch(console.error), 15000);
  app.get("/api/bookings", async (r, s) => {
    login(r);
    s.json(
      await query(
        `select b.*,c.name,c.images[1] as image,u.email,u.name as driver,
 (select count(*)::int from documents d where d.booking=b.id) as docs
 from bookings b join cars c on b.car=c.id join users u on b.customer=u.id
 where customer=$1 or $2 order by expires desc`,
        [r.user.id, r.user.admin],
      ),
    );
  });
  app.post("/api/bookings", async (r, s) => {
    login(r);
    check(!r.user.admin, "Use a customer account", 403);
    const { car, start, end } = r.body,
      days = dates(r.body);
    s.json(
      await tx(async (c) => {
        const [vehicle] = await query(
          "select * from cars where id=$1 and state='available' for update",
          [car],
          c,
        );
        check(vehicle, "Car unavailable", 409);
        await expire(c);
        return (
          await query(
            "insert into bookings(customer,car,start_at,end_at,rent,deposit) values($1,$2,$3,$4,$5,$6) returning *",
            [r.user.id, car, start, end, vehicle.price * days, vehicle.deposit],
            c,
          )
        )[0];
      }),
    );
  });
  app.post("/api/bookings/:id", async (r, s) => {
    login(r);
    const { action, originals, fee = 0, notes = "" } = r.body;
    s.json(
      await tx(async (c) => {
        const [b] = await query(
          "select * from bookings where id=$1 for update",
          [r.params.id],
          c,
        );
        check(
          b && (r.user.admin || r.user.id === b.customer),
          "Unknown booking",
          404,
        );
        if (action !== "cancel") admin(r);
        const transitions = {
          cancel: ["cancelled", "held", "paid", "approved"],
          approve: ["approved", "paid"],
          reject: ["rejected", "paid"],
          handover: ["active", "approved"],
          complete: ["completed", "active"],
        };
        const [status, ...from] = Object.hasOwn(transitions, action)
          ? transitions[action]
          : [];
        check(from.includes(b.status), "Invalid booking transition", 409);
        if (action === "handover")
          check(
            originals === true &&
              Date.now() >= +b.start_at - 900000 &&
              Date.now() < +b.end_at,
            "Verify originals within the pickup window",
          );
        check(
          Number.isInteger(fee) &&
            fee >= 0 &&
            fee <= b.deposit &&
            (!fee || action === "complete") &&
            typeof notes === "string" &&
            notes.length < 500,
        );
        if (action === "complete" || action === "reject")
          check(notes.trim(), "Provide inspection or rejection notes");
        const refund =
          action === "complete"
            ? b.deposit - fee
            : b.payment_id && ["cancel", "reject"].includes(action)
              ? b.rent + b.deposit
              : 0;
        return (
          await query(
            "update bookings set status=$2,fee=$3,notes=$4,refund_due=$5 where id=$1 returning *",
            [b.id, status, fee, notes, refund],
            c,
          )
        )[0];
      }),
    );
  });
};
