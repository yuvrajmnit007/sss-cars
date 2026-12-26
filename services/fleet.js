import { query, tx, admin, check, photo, dates } from "../lib.js";
export default (app, cache) => {
  app.get("/api/fleet", async (r, s) => {
    if (r.query.all) {
      admin(r);
      return s.json(await query("select * from cars order by name"));
    }
    let cars = JSON.parse(await cache.get("cars").catch(() => null));
    if (!cars) {
      cars = await query(
        "select * from cars where state='available' order by name",
      );
      await cache.set("cars", JSON.stringify(cars), { EX: 45 }).catch(() => {});
    }
    if (r.query.start || r.query.end) {
      dates(r.query);
      const busy = await query(
        "select car from bookings where (status in ('paid','approved','active') or status='held' and expires>now()) and tstzrange(start_at,end_at)&&tstzrange($1,$2)",
        [r.query.start, r.query.end],
      );
      cars = cars.filter((c) => !busy.some((b) => b.car === c.id));
    }
    s.json(cars);
  });
  app.get("/api/fleet/photo/:id", async (r, s) => {
    const [p] = await query("select data from photos where id=$1", [
      r.params.id,
    ]);
    check(p, "Missing image", 404);
    s.type("jpg").send(p.data);
  });
  app.post("/api/fleet", async (r, s) => {
    admin(r);
    const {
      id,
      name,
      kind,
      fuel,
      gear,
      seats,
      price,
      deposit,
      state,
      uploads = [],
    } = r.body;
    check(
      [name, kind, fuel, gear].every(
        (v) => typeof v === "string" && v.trim() && v.length < 90,
      ) &&
        [seats, price, deposit].every(
          (v) => Number.isInteger(v) && v >= 0 && v <= 1000000,
        ) &&
        seats > 0 &&
        seats <= 20 &&
        price > 0 &&
        ["available", "maintenance", "removed"].includes(state) &&
        Array.isArray(uploads) &&
        uploads.length <= 6,
    );
    const photos = [];
    for (const data of uploads) photos.push(await photo(data));
    await tx(async (c) => {
      const [old] = await query(
        "select * from cars where id=$1 for update",
        [id],
        c,
      );
      check(!id || old);
      if (id && state !== "available")
        check(
          !(
            await query(
              "select 1 from bookings where car=$1 and status in ('held','paid','approved','active')",
              [id],
              c,
            )
          ).length,
          "Resolve open bookings first",
          409,
        );
      let images = [];
      for (const data of photos)
        images.push(
          "/api/fleet/photo/" +
            (
              await query(
                "insert into photos(data) values($1) returning id",
                [data],
                c,
              )
            )[0].id,
        );
      if (!images.length) images = old?.images;
      check(images?.length, "Add at least one photo");
      const args = [
        name,
        kind,
        fuel,
        gear,
        seats,
        price,
        deposit,
        state,
        images,
      ];
      if (id)
        await query(
          "update cars set name=$1,kind=$2,fuel=$3,gear=$4,seats=$5,price=$6,deposit=$7,state=$8,images=$9 where id=$10",
          [...args, id],
          c,
        );
      else
        await query(
          "insert into cars(name,kind,fuel,gear,seats,price,deposit,state,images) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          args,
          c,
        );
    });
    await cache.del("cars").catch(() => {});
    s.json({});
  });
};
