import { readFileSync } from "node:fs";
import { db, query, env, hash } from "./lib.js";
await query(readFileSync("schema.sql", "utf8"));
await query(
  "insert into users(name,email,password,admin) values($1,$2,$3,true) on conflict do nothing",
  [
    "Fleet manager",
    env.ADMIN_EMAIL.toLowerCase(),
    await hash(env.ADMIN_PASSWORD),
  ],
);
if (env.DEMO === "true")
  for (const [name, kind, fuel, gear, seats, price, img] of [
    [
      "BMW M4",
      "Coupe",
      "Petrol",
      "Automatic",
      4,
      5900,
      "1555215695-3004980ad54e",
    ],
    [
      "Audi R8",
      "Coupe",
      "Petrol",
      "Automatic",
      2,
      8400,
      "1618843479313-40f8afb4b4d8",
    ],
    [
      "Ford Mustang",
      "Coupe",
      "Petrol",
      "Manual",
      4,
      6500,
      "1584345604476-8ec5e12e42dd",
    ],
    [
      "Mercedes-Benz",
      "Sedan",
      "Diesel",
      "Automatic",
      5,
      4900,
      "1617788138017-80ad40651399",
    ],
    [
      "Jeep Wrangler",
      "SUV",
      "Diesel",
      "Manual",
      5,
      3900,
      "1533473359331-0135ef1b58bf",
    ],
    [
      "Tesla Model 3",
      "Sedan",
      "Electric",
      "Automatic",
      5,
      5500,
      "1560958089-b8a1929cea89",
    ],
  ])
    await query(
      "insert into cars(name,kind,fuel,gear,seats,price,deposit,images) values($1,$2,$3,$4,$5,$6,5000,$7) on conflict do nothing",
      [
        name,
        kind,
        fuel,
        gear,
        seats,
        price,
        ["https://images.unsplash.com/photo-" + img + "?w=900&q=82&fit=crop"],
      ],
    );
await db.end();
