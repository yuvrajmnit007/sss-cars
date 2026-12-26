import express from "express";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { env, check } from "../lib.js";
export default (app, cache) => {
  const limit = (prefix, max) =>
    rateLimit({
      windowMs: 60000,
      limit: max,
      store: new RedisStore({
        prefix,
        sendCommand: (...args) => cache.sendCommand(args),
      }),
      message: { error: "Try again in a minute" },
    });
  app.use((r, s, next) => {
    s.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  app.use(express.static("dist"));
  app.get("/health", (r, s) => s.json({ ok: cache.isReady }));
  app.post(["/api/auth/login", "/api/auth/register"], limit("login:", 15));
  app.use(
    "/api",
    limit("api:", 300),
    express.raw({ type: () => true, limit: "16mb" }),
    async (r, s) => {
      const service = r.path.split("/")[1];
      check(
        [
          "auth",
          "fleet",
          "bookings",
          "documents",
          "payments",
          "notifications",
        ].includes(service),
        "Unknown route",
        404,
      );
      if (r.method !== "GET" && r.path !== "/payments/webhook")
        check(r.get("x-sss") === "1", "Invalid request", 403);
      let user = null;
      try {
        user = jwt.verify(
          r.headers.cookie?.match(/(?:^|; *)session=([^;]+)/)?.[1],
          env.JWT_KEY,
        );
      } catch {}
      const result = await fetch("http://" + service + ":3000/api" + r.url, {
        method: r.method,
        redirect: "error",
        headers: {
          "content-type": "application/json",
          "x-user": JSON.stringify(user),
          "x-razorpay-signature": r.get("x-razorpay-signature") || "",
        },
        body: r.body?.length ? r.body : undefined,
        signal: AbortSignal.timeout(18000),
      });
      s.set("Cache-Control", "no-store");
      for (const h of ["content-type", "set-cookie"])
        if (result.headers.has(h)) s.set(h, result.headers.get(h));
      s.status(result.status).send(Buffer.from(await result.arrayBuffer()));
    },
  );
};
