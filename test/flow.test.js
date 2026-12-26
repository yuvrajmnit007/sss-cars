import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { setTimeout as wait } from "node:timers/promises";
const base = "http://127.0.0.1:8080/api/";
async function call(path, data, cookie = "") {
  const res = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: { cookie, "x-sss": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return {
    code: res.status,
    cookie: res.headers.get("set-cookie")?.split(";")[0],
    body: res.headers.get("content-type")?.includes("json")
      ? await res.json()
      : await res.arrayBuffer(),
  };
}
test("local demo booking lifecycle, race and access controls", async () => {
  process.loadEnvFile();
  assert.equal((await call("payments/mode")).body.demo, true);
  const account = await call("auth/register", {
    name: "Test driver",
    email: crypto.randomUUID() + "@example.com",
    password: crypto.randomUUID(),
  });
  assert.equal(account.code, 200);
  const manager = await call("auth/login", {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  assert.equal(manager.body.admin, true);
  const user = (path, data) => call(path, data, account.cookie),
    admin = (path, data) => call(path, data, manager.cookie);
  const image =
    "data:image/jpeg;base64," +
    (
      await sharp({
        create: { width: 20, height: 20, channels: 3, background: "blue" },
      })
        .jpeg()
        .toBuffer()
    ).toString("base64");
  const car = {
    name: "QA " + crypto.randomUUID(),
    kind: "SUV",
    gear: "Manual",
    fuel: "Petrol",
    price: 1000,
    deposit: 2000,
    seats: 5,
    uploads: [image],
    state: "available",
  };
  assert.equal((await user("fleet", car)).code, 403);
  assert.equal((await admin("fleet", car)).code, 200);
  car.id = (await user("fleet")).body.find((c) => c.name === car.name).id;
  const trip = {
    car: car.id,
    start: new Date(Date.now() + 300000),
    end: new Date(Date.now() + 3600000),
  };
  const now = Date.now();
  const results = await Promise.all(
    Array.from({ length: 24 }, () => user("bookings", trip)),
  );
  console.log("24 concurrent holds in ms", Date.now() - now);
  assert.equal(results.filter((r) => r.code === 409).length, 23);
  const { id } = results.find((r) => r.code === 200).body;
  assert.equal((await user("payments/order", { id })).code, 409);
  assert.equal(
    (await user("documents/" + id, { licence: image, identity: image })).code,
    200,
  );
  assert.equal((await user("documents/" + id + "/identity")).code, 403);
  assert.equal((await admin("documents/" + id + "/identity")).code, 200);
  assert.equal((await user("payments/order", { id })).body.amount, 300000);
  for (let i = 0; i < 2; i++)
    assert.equal((await user("payments/verify", { id })).code, 200);
  const path = "bookings/" + id;
  assert.equal((await user(path, { action: "approve" })).code, 403);
  assert.equal(
    (await admin(path, { action: "handover", originals: true })).code,
    409,
  );
  assert.equal((await admin(path, { action: "approve" })).code, 200);
  assert.equal((await admin(path, { action: "handover" })).code, 400);
  assert.equal(
    (await admin(path, { action: "handover", originals: true })).code,
    200,
  );
  assert.equal(
    (
      await admin(path, {
        action: "complete",
        fee: 200,
        notes: "Test inspection",
      })
    ).body.refund_due,
    1800,
  );
  assert.equal(
    (await admin("payments/refund", { id })).body.status,
    "processed",
  );
  assert.equal((await admin("payments/refund", { id })).code, 409);
  const next = await user("bookings", trip);
  assert.equal(
    (await user("bookings/" + next.body.id, { action: "cancel" })).code,
    200,
  );
  assert.equal(
    (await admin("fleet", { ...car, state: "removed", uploads: [] })).code,
    200,
  );
  for (let i = 0; i < 20; i++) {
    if (
      (await user("notifications")).body.some((n) => n.status === "completed")
    )
      return;
    await wait(500);
  }
  assert.fail("Kafka event missing");
});
