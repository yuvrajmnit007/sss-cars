import { env, query, hash, check, login } from "../lib.js";
import jwt from "jsonwebtoken";
import { timingSafeEqual } from "node:crypto";
export default (app) => {
  const options = {
    httpOnly: true,
    secure: env.DEMO !== "true" && env.SECURE_COOKIE === "true",
    sameSite: "strict",
    path: "/",
  };
  app.post(["/api/auth/register", "/api/auth/login"], async (r, s) => {
    const { name, password } = r.body,
      email = String(r.body.email).trim().toLowerCase();
    check(/^\S+@\S+\.\S+$/.test(email) && email.length < 255, "Invalid email");
    if (r.path.endsWith("register")) {
      check(
        typeof name === "string" && name.trim() && name.length < 100,
        "Enter name",
      );
      await query("insert into users(name,email,password) values($1,$2,$3)", [
        name.trim(),
        email,
        await hash(password),
      ]);
    }
    const [u] = await query("select * from users where email=$1", [email]);
    const attempt = await hash(password, u?.password.split(":")[0]);
    check(
      u && timingSafeEqual(Buffer.from(u.password), Buffer.from(attempt)),
      "Invalid credentials",
      401,
    );
    s.cookie(
      "session",
      jwt.sign({ id: u.id, admin: u.admin }, env.JWT_KEY, { expiresIn: "8h" }),
      { ...options, maxAge: 28800000 },
    ).json({ name: u.name, email, phone: u.phone, admin: u.admin });
  });
  app.post("/api/auth/logout", (r, s) =>
    s.clearCookie("session", options).json({}),
  );
  app.get("/api/auth/me", async (r, s) =>
    s.json(
      r.user
        ? (
            await query(
              "select name,email,admin,phone from users where id=$1",
              [r.user.id],
            )
          )[0]
        : null,
    ),
  );
  app.post("/api/auth/profile", async (r, s) => {
    login(r);
    const name = String(r.body.name || "").trim();
    check(name && name.length < 100);
    const phone = String(r.body.phone || "").trim();
    check(
      !phone || /^\+[1-9]\d{7,14}$/.test(phone),
      "Include country code, digits only after +",
    );
    await query("update users set name=$1,phone=$3 where id=$2", [
      name,
      r.user.id,
      phone || null,
    ]);
    s.json({});
  });
};
