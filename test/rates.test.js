import test from "node:test";
import assert from "node:assert/strict";
import { estimate } from "../web/rates.js";
const model = { price: 1000, hourly: 100, daytime: 650, nightly: 550 };
function cost(start, end) {
  return estimate(
    model,
    "2027-01-" + start + ":00+05:30",
    "2027-01-" + end + ":00+05:30",
  ).total;
}
test("Tonk rates at day and night boundaries and across midnight", () => {
  assert.equal(cost("01T08:00", "01T20:00"), 650);
  assert.equal(cost("01T20:00", "02T08:00"), 550);
  assert.equal(cost("01T20:00", "02T09:00"), 650);
  assert.equal(cost("01T07:00", "01T20:00"), 750);
  assert.equal(cost("01T19:30", "01T20:31"), 200);
  assert.equal(cost("01T10:00", "02T10:00"), 1000);
  assert.equal(cost("01T19:15", "03T19:16"), 2100);
  assert.equal(cost("01T23:15", "02T00:15"), 100);
});
