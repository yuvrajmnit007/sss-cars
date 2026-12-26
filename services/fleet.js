import { query, tx, admin, check, photo, dates } from "../lib.js";
export default (app, cache) => {
  app.get("/api/fleet", async (r, s) => {
    if (r.query.all) {
      admin(r);
      return s.json(await query("select * from cars order by name"));
    }
    let cars = JSON.parse(await cache.get("catalog-v3").catch(() => null));
    if (!cars) {
      cars = await query(
        "select * from cars where state='available' order by name",
      );
      await cache
        .set("catalog-v3", JSON.stringify(cars), { EX: 45 })
        .catch(() => {});
    }
    if (r.query.start || r.query.end) dates(r.query);
    const slots = await query(
      "select car,unit,start_at,end_at from bookings where status in ('paid','approved','active') and end_at>now() order by start_at",
    );
    s.json(
      cars.map(({ deposit, ...car }) => {
        const calendar = slots.filter((b) => b.car === car.id);
        const busy = new Set(
          calendar
            .filter((b) =>
              r.query.start
                ? +b.start_at < Date.parse(r.query.end) &&
                  +b.end_at > Date.parse(r.query.start)
                : +b.start_at <= Date.now(),
            )
            .map((b) => b.unit),
        );
        return { ...car, calendar, available: car.units - busy.size };
      }),
    );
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
      hourly = Math.ceil(price * 0.1),
      daytime = Math.ceil(price * 0.65),
      nightly = Math.ceil(price * 0.55),
      units,
      state,
      uploads = [],
    } = r.body;
    check(
      [name, kind, fuel, gear].every(
        (v) => typeof v === "string" && v.trim() && v.length < 90,
      ) &&
        [seats, price, units, hourly, daytime, nightly].every(
          (v) => Number.isInteger(v) && v >= 0 && v <= 1000000,
        ) &&
        units >= 1 &&
        units <= 50 &&
        seats > 0 &&
        seats <= 20 &&
        Math.min(price, hourly, daytime, nightly) > 0 &&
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
      if (id && (state !== "available" || units < old.units))
        check(
          !(
            await query(
              "select 1 from bookings where car=$1 and status in ('requested','paid','approved','active')",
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
        units,
        state,
        images,
        hourly,
        daytime,
        nightly,
      ];
      if (id)
        await query(
          "update cars set name=$1,kind=$2,fuel=$3,gear=$4,seats=$5,price=$6,units=$7,state=$8,images=$9,hourly=$10,daytime=$11,nightly=$12 where id=$13",
          [...args, id],
          c,
        );
      else
        await query(
          "insert into cars(name,kind,fuel,gear,seats,price,units,state,images,hourly,daytime,nightly) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
          args,
          c,
        );
    });
    await cache.del("catalog-v3").catch(() => {});
    s.json({});
  });
};
