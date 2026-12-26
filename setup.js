import fs from "node:fs";
import { randomBytes } from "node:crypto";
const env = fs
  .readFileSync(".env.example", "utf8")
  .replace(
    /^(DB_PASSWORD|JWT_KEY|DOC_KEY|ADMIN_PASSWORD)=$/gm,
    (_, key) => key + "=" + randomBytes(32).toString("hex"),
  );
fs.writeFileSync(".env", env, { flag: "wx", mode: 0o600 });
