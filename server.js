import express from "express";
import { createClient } from "redis";
import { env } from "./lib.js";
const role = env.ROLE || process.argv[2],
  app = express();
app.disable("x-powered-by");
const cache = createClient({
  url: "redis://redis:6379",
  disableOfflineQueue: true,
});
if (["gateway", "fleet"].includes(role)) {
  cache.on("error", (e) => console.error(e.message));
  await cache.connect();
}
if (role !== "gateway") {
  app.use(express.json({ limit: "16mb", verify: (r, s, b) => (r.raw = b) }));
  app.use((r, s, next) => {
    r.user = JSON.parse(r.get("x-user") || "null");
    next();
  });
}
await (await import("./services/" + role + ".js")).default(app, cache);
app.use((e, r, s, next) => {
  if (e.code === "23P01" || e.code === "23505")
    return s.status(409).json({ error: "Already exists or dates unavailable" });
  if (!e.status) console.error(e.code || e.message);
  s.status(e.status || 500).json({
    error:
      e.status === 413
        ? "Upload under 16 MB"
        : e.status
          ? e.message
          : "Service unavailable",
  });
});
const server = app.listen(3000);
if (role === "gateway") (await import("./services/live.js")).proxyLive(server);
if (app.locals.upgrade) server.on("upgrade", app.locals.upgrade);
process.once("SIGTERM", async () => {
  setTimeout(() => process.exit(1), 8500).unref();
  const closed = new Promise((resolve) => server.close(resolve));
  await app.locals.shutdown?.();
  await closed;
  process.exit(0);
});
