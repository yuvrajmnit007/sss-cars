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
  assert.equal(
    (await (await fetch(new URL("/health", base))).json()).demo,
    true,
  );
  assert.equal((await call("payments/mode")).code, 404);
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
    units: 2,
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
  Object.assign(trip, {
    phone: "9876543210",
    message: "Can I pick up in Tonk?",
  });
  const other = await call("auth/register", {
    name: "Second customer",
    email: crypto.randomUUID() + "@example.com",
    password: crypto.randomUUID(),
  });
  const guest = (path, data) => call(path, data, other.cookie);
  const docs = { licence: image, identity: image };
  const available = async () =>
    (
      await user(
        "fleet?" +
          new URLSearchParams({
            start: trip.start.toISOString(),
            end: trip.end.toISOString(),
          }),
      )
    ).body.find((c) => c.id === car.id);
  assert.equal((await user("bookings", { ...trip, phone: "" })).code, 400);
  const pair = await user("bookings", { ...trip, quantity: 2 });
  assert.equal(pair.code, 200, JSON.stringify(pair.body));
  const [a, b] = pair.body;
  assert.equal((await user("bookings", trip)).code, 409);
  const [d] = (await guest("bookings", trip)).body;
  assert.equal((await available()).available, 2);
  const chat = "bookings/" + a.id + "/chat";
  assert.equal((await guest(chat)).code, 404);
  assert.equal((await guest(chat, { message: "Hi" })).code, 404);
  const listing = (await admin("bookings")).body.find((t) => t.id === a.id);
  assert.equal(listing.phone, "+919876543210");
  assert.equal(listing.unread, 1);
  assert.equal(listing.rent, 100);
  assert.deepEqual(listing.breakdown, [{ label: "Hour", count: 1, rate: 100 }]);
  assert.equal(listing.preview, trip.message);
  assert.equal(
    (await admin(chat, { message: "Yes, please upload your documents" })).code,
    200,
  );
  assert.equal((await user(chat)).body.length, 2);
  assert.equal(
    (await user("bookings/" + a.id, { action: "approve" })).code,
    403,
  );
  const approve = (t) => admin("bookings/" + t.id, { action: "approve" });
  assert.equal((await approve(a)).code, 409);
  for (const t of [a, b, d])
    assert.equal(
      (await (t === d ? guest : user)("documents/" + t.id, docs)).code,
      200,
    );
  assert.equal((await user("documents/" + a.id + "/identity")).code, 403);
  assert.equal((await admin("documents/" + a.id + "/identity")).code, 200);
  const results = await Promise.all([a, b, d].map(approve));
  console.log(
    "Simultaneous approvals",
    results.map((r) => r.code),
  );
  assert.deepEqual(results.map((r) => r.code).sort(), [200, 200, 409]);
  assert.deepEqual(
    results
      .filter((r) => r.code === 200)
      .map((r) => r.body.unit)
      .sort(),
    [1, 2],
  );
  const booked = await available();
  assert.equal(booked.available, 0);
  assert.equal(booked.calendar.length, 2);
  assert.equal(booked.calendar[0].end_at, trip.end.toISOString());
  assert.equal((await user("bookings", trip)).code, 409);
  const later = await user("bookings", {
    ...trip,
    start: trip.end,
    end: new Date(+trip.end + 3600000),
    quantity: 2,
  });
  assert.equal(later.code, 200);
  for (const t of later.body) {
    assert.equal((await user("documents/" + t.id, docs)).code, 200);
    assert.equal((await approve(t)).code, 200);
    const early = await admin("bookings/" + t.id, {
      action: "handover",
      originals: true,
    });
    assert.equal(early.code, 409);
    assert.match(early.body.error, /Handover opens.*IST/);
    assert.equal(
      (await user("bookings/" + t.id, { action: "cancel" })).code,
      200,
    );
  }
  const declined = [a, b, d][results.findIndex((r) => r.code === 409)];
  assert.equal(
    (
      await admin("bookings/" + declined.id, {
        action: "reject",
        notes: "No vehicles",
      })
    ).code,
    200,
  );
  for (const t of [a, b, d].filter((x) => x !== declined)) {
    const path = "bookings/" + t.id;
    assert.equal((await admin(path, { action: "handover" })).code, 400);
    assert.equal(
      (await admin(path, { action: "handover", originals: true })).code,
      200,
    );
    assert.equal(
      (await admin(path, { action: "complete", notes: "Inspection done" }))
        .code,
      200,
    );
  }
  assert.equal((await available()).available, 2);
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
