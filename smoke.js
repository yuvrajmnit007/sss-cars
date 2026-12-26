import { chromium } from "playwright-core";
import assert from "node:assert/strict";
assert.equal(
  (await (await fetch("http://127.0.0.1:8080/api/payments/mode")).json()).demo,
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
  await p.waitForSelector("text=Available cars");
  await p.locator(".card").first().click();
  await click("Sign in to reserve");
  await click("Create account");
  await p.fill("[name=name]", "Demo Driver");
  await p.fill("[name=email]", crypto.randomUUID() + "@example.com");
  await p.fill("[name=password]", crypto.randomUUID());
  await click("Create account");
  await click("Reserve for 15 minutes");
  for (const k of ["licence", "identity"])
    await p.setInputFiles("[name=" + k + "]", "/tmp/sss-mobile.jpg");
  await click("Submit documents");
  await click("Simulate payment");
  await p.waitForSelector("text=Paid • under review");
  p.on("dialog", (d) => d.accept());
  await click("Cancel booking");
  await p.waitForSelector("text=Cancelled");
  console.log("Mobile checkout passed");
} finally {
  await browser.close();
}
