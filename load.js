import assert from "node:assert/strict";
const base = "http://127.0.0.1:8080/api/";
assert.equal((await (await fetch(new URL("/health", base))).json()).demo, true);
const start = new Date(Date.now() + 86400000).toISOString(),
  end = new Date(Date.now() + 172800000).toISOString();
const url = base + "fleet?" + new URLSearchParams({ start, end });
const samples = [],
  errors = [];
const before = performance.now();
await Promise.all(
  Array.from({ length: 20 }, async () => {
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      const response = await fetch(url);
      if (!response.ok || !Array.isArray(await response.json()))
        errors.push(response.status);
      samples.push(performance.now() - t);
    }
  }),
);
samples.sort((a, b) => a - b);
console.log({
  requests: samples.length,
  errors: errors.length,
  elapsedMs: Math.round(performance.now() - before),
  p95Ms: Math.round(samples[189]),
});
assert.equal(errors.length, 0);
