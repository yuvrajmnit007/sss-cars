import { createHmac, timingSafeEqual } from "node:crypto";
import { env, admin, check, login, query, tx } from "../lib.js";
const demo = env.DEMO === "true",
  key = env.RAZORPAY_KEY_ID,
  secret = env.RAZORPAY_KEY_SECRET;
function verify(data, signature, token) {
  check(
    token &&
      /^[0-9a-f]{64}$/.test(signature) &&
      timingSafeEqual(
        createHmac("sha256", token).update(data).digest(),
        Buffer.from(signature, "hex"),
      ),
    "Invalid signature",
    403,
  );
}
async function razor(path, data) {
  check(
    !demo && key && secret && env.RAZORPAY_WEBHOOK_SECRET,
    "Configure Razorpay first",
    503,
  );
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      authorization:
        "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  check(response.ok, "Razorpay request failed", 502);
  return response.json();
}
async function capture(payment) {
  return tx(async (c) => {
    const [b] = await query(
      "select *,expires>clock_timestamp() as valid from bookings where order_id=$1 for update",
      [payment.order_id],
      c,
    );
    check(
      b &&
        payment.status === "captured" &&
        payment.currency === "INR" &&
        payment.amount === (b.rent + b.deposit) * 100,
      "Payment details mismatch",
      409,
    );
    if (b.payment_id) {
      check(b.payment_id === payment.id, "Payment already recorded", 409);
      return {};
    }
    const ok = b.status === "held" && b.valid;
    await query(
      "update bookings set status=$1,payment_id=$2,refund_due=$3 where id=$4",
      [
        ok ? "paid" : "late_payment",
        payment.id,
        ok ? 0 : b.rent + b.deposit,
        b.id,
      ],
      c,
    );
    return {};
  });
}
export default (app) => {
  app.get("/api/payments/mode", (r, s) => s.json({ demo }));
  app.post("/api/payments/order", async (r, s) => {
    login(r);
    s.json(
      await tx(async (c) => {
        const [b] = await query(
          "select * from bookings where id=$1 and customer=$2 and status='held' and expires>now() and (select count(*) from documents where booking=bookings.id)=2 for update",
          [r.body.id, r.user.id],
          c,
        );
        check(b, "Upload both documents before the hold expires", 409);
        const amount = 100 * (b.rent + b.deposit);
        let order_id = b.order_id;
        if (!order_id) {
          order_id = demo
            ? "demo_" + b.id
            : (
                await razor("orders", {
                  amount,
                  currency: "INR",
                  receipt: b.id,
                })
              ).id;
          await query(
            "update bookings set order_id=$1 where id=$2",
            [order_id, b.id],
            c,
          );
        }
        return { order_id, amount, key: demo ? undefined : key, demo };
      }),
    );
  });
  app.post("/api/payments/verify", async (r, s) => {
    login(r);
    const { id, razorpay_payment_id: pid, razorpay_signature } = r.body;
    const [b] = await query(
      "select * from bookings where id=$1 and customer=$2",
      [id, r.user.id],
    );
    check(b?.order_id);
    if (demo) {
      check(b.order_id.startsWith("demo_"));
      return s.json(
        await capture({
          id: b.order_id,
          order_id: b.order_id,
          status: "captured",
          currency: "INR",
          amount: 100 * (b.rent + b.deposit),
        }),
      );
    }
    verify(b.order_id + "|" + pid, razorpay_signature, secret);
    const p = await razor("payments/" + encodeURIComponent(pid));
    check(p.order_id === b.order_id && p.id === pid);
    s.json(await capture(p));
  });
  app.post("/api/payments/webhook", async (r, s) => {
    check(!demo);
    verify(r.raw, r.get("x-razorpay-signature"), env.RAZORPAY_WEBHOOK_SECRET);
    if (r.body.event === "payment.captured")
      await capture(r.body.payload.payment.entity);
    s.json({});
  });
  app.post("/api/payments/refund", async (r, s) => {
    admin(r);
    const [b] = await query(
      "update bookings set refund_status='reconcile' where id=$1 and refund_due>0 and refund_status is null and payment_id is not null returning *",
      [r.body.id],
    );
    check(b, "Refund already attempted or not due", 409);
    check(
      demo === b.payment_id.startsWith("demo_"),
      "Review payment environment",
      409,
    );
    const result = demo
      ? { id: "refund_" + b.id, status: "processed" }
      : await razor(
          "payments/" + encodeURIComponent(b.payment_id) + "/refund",
          { amount: b.refund_due * 100, notes: { booking: b.id } },
        );
    await query(
      "update bookings set refund_id=$1,refund_status=$2 where id=$3",
      [result.id, result.status, b.id],
    );
    s.json(result);
  });
  app.post("/api/payments/check", async (r, s) => {
    admin(r);
    const [b] = await query("select refund_id from bookings where id=$1", [
      r.body.id,
    ]);
    check(b?.refund_id && !demo);
    const result = await razor("refunds/" + encodeURIComponent(b.refund_id));
    await query("update bookings set refund_status=$1 where id=$2", [
      result.status,
      r.body.id,
    ]);
    s.json({});
  });
};
