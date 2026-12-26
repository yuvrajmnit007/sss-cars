import { query, tx, admin, check, login, photo, env } from "../lib.js";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
const key = Buffer.from(env.DOC_KEY, "hex");
export default (app) => {
  app.post("/api/documents/:id", async (r, s) => {
    login(r);
    const id = r.params.id;
    await tx(async (c) => {
      const [b] = await query(
        "select id from bookings where id=$1 and customer=$2 and status='held' and expires>now() and order_id is null for update",
        [id, r.user.id],
        c,
      );
      check(b, "Hold expired or locked", 409);
      for (const kind of ["licence", "identity"]) {
        const iv = randomBytes(12),
          cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(id + kind));
        const data = Buffer.concat([
          iv,
          cipher.update(await photo(r.body[kind])),
          cipher.final(),
          cipher.getAuthTag(),
        ]);
        await query(
          "insert into documents values($1,$2,$3) on conflict(booking,kind) do update set data=excluded.data",
          [id, kind, data],
          c,
        );
      }
    });
    s.json({});
  });
  app.get("/api/documents/:id/:kind", async (r, s) => {
    admin(r);
    const { id, kind } = r.params;
    const [doc] = await query(
      "select data from documents where booking=$1 and kind=$2",
      [id, kind],
    );
    check(doc, "No document", 404);
    const data = doc.data,
      cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    cipher.setAAD(Buffer.from(id + kind));
    cipher.setAuthTag(data.subarray(-16));
    s.type("jpg").send(
      Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]),
    );
  });
};
