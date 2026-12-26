import { chromium } from "playwright-core";
import assert from "node:assert/strict";
assert.equal(
  (await (await fetch("http://127.0.0.1:8080/health")).json()).demo,
  true,
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1350, height: 940 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.error(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  p.on("requestfailed", (r) => console.log(r.failure(), r.url()));
  await p.goto("http://127.0.0.1:8080");
  await p.waitForSelector(".card");
  await p.waitForLoadState("networkidle");
  await p.screenshot({ path: "/tmp/sss-desktop.jpg", fullPage: true });
  console.log(
    await p
      .locator(".card img")
      .evaluateAll((els) => els.map((e) => e.naturalWidth)),
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "/tmp/sss-mobile.jpg" });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).last().click();
  await click("Search cars");
  await p.waitForSelector("text=Availability for your dates");
  const chosen = p
    .locator(".card")
    .filter({ hasText: "1 of 1 available" })
    .first();
  const model = await chosen.locator("h3").innerText();
  await chosen.click();
  await click("Sign in to message");
  await click("Create account");
  await p.fill("[name=name]", "Demo Driver");
  await p.fill("[name=email]", crypto.randomUUID() + "@example.com");
  await p.fill("[name=password]", crypto.randomUUID());
  await click("Create account");
  process.loadEnvFile();
  const msg = "Trip request " + crypto.randomUUID();
  await p.fill("[name=phone]", "9876543210");
  await p.fill("[name=message]", msg);
  await click("Send request & chat");
  await p.waitForSelector(".bubble");
  await p.screenshot({ path: "/tmp/sss-mytrip.jpg", fullPage: true });
  for (const k of ["licence", "identity"])
    await p.setInputFiles("[name=" + k + "]", "/tmp/sss-mobile.jpg");
  await click("Submit documents");
  await p.waitForSelector("text=Both images submitted");
  const a = await browser.newPage({ viewport: { width: 1360, height: 950 } });
  a.setDefaultTimeout(9000);
  a.on("pageerror", (e) => console.error(e.message));
  await a.goto("http://127.0.0.1:8080");
  await a.waitForSelector(".card");
  await a.locator("nav .pill").click();
  await a.fill("[name=email]", process.env.ADMIN_EMAIL);
  await a.fill("[name=password]", process.env.ADMIN_PASSWORD);
  await a.locator("form button.primary").last().click();

  await a.locator(".thread").filter({ hasText: msg }).first().click();
  await a.waitForSelector('.driver a[href="tel:+919876543210"]');
  await a.fill(".composer input", "Jaipur pickup confirmed");
  await a.getByRole("button", { name: "Send message" }).click();
  await p.waitForSelector("text=Jaipur pickup confirmed");
  await a.screenshot({ path: "/tmp/sss-admin.jpg" });
  a.on("dialog", (d) => d.accept());
  await a.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForSelector("text=Assigned car");
  const view = await browser.newPage();
  await view.goto("http://127.0.0.1:8080");
  await view.waitForSelector(".taken");
  await view
    .locator(".card")
    .filter({ hasText: model, has: view.locator(".taken") })
    .first()
    .click();
  await view.waitForSelector("text=Booked slots");
  await view.locator(".modal button").filter({ hasText: "instead" }).click();
  await view.waitForSelector("text=Sign in to message");
  p.on("dialog", (d) => d.accept());
  await click("Cancel booking");
  await p.waitForSelector('.carline strong:text("Cancelled")');
  console.log(
    "Customer, admin, private chat, slot display, date change and cancellation passed",
  );
} finally {
  await browser.close();
}
