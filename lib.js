import pg from "pg";
import { promisify } from "node:util";
import { randomBytes, scrypt } from "node:crypto";
import sharp from "sharp";
export const env = process.env,
  db = new pg.Pool({ max: 8 });
export const query = async (sql, args, c = db) =>
  (await c.query(sql, args)).rows;
export async function tx(fn) {
  const c = await db.connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export function check(ok, message = "Invalid input", status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const admin = (r) => check(r.user?.admin, "Admin access required", 403);
export const login = (r) => check(r.user?.id, "Please sign in", 401);
export async function hash(password, salt = randomBytes(16).toString("hex")) {
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 128,
    "Use 10–128 characters",
  );
  return (
    salt + ":" + (await promisify(scrypt)(password, salt, 64)).toString("hex")
  );
}
export async function photo(value) {
  check(
    typeof value === "string" &&
      /^data:image\/(png|jpeg|webp);base64,/.test(value),
    "Upload JPEG, PNG or WebP",
  );
  try {
    return await sharp(Buffer.from(value.split(",")[1], "base64"), {
      limitInputPixels: 25000000,
    })
      .rotate()
      .resize({ width: 1800, withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    check(false, "Invalid or oversized image");
  }
}
export function dates({ start, end }) {
  const duration = Date.parse(end) - Date.parse(start);
  check(
    Date.parse(start) > Date.now() && duration > 0 && duration <= 90 * 86400000,
    "Select future dates up to 90 days apart",
  );
  return Math.ceil(duration / 86400000);
}
export const expire = (c) =>
  query(
    "update bookings set status='expired' where (status='requested' and end_at<=now()) or (status='held' and expires<=now())",
    [],
    c,
  );
