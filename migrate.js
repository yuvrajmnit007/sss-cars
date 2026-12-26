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
      "BMW 3 Series",
      "Sedan",
      "Petrol",
      "Automatic",
      5,
      5900,
      "1555215695-3004980ad54e",
    ],
    [
      "Mercedes-AMG GT",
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
      "Tesla Roadster",
      "Coupe",
      "Electric",
      "Automatic",
      2,
      4900,
      "1617788138017-80ad40651399",
    ],
    [
      "Dodge Durango",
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
  ]) {
    const src =
      "https://images.unsplash.com/photo-" + img + "?w=900&q=82&fit=crop";
    const previous = {
      "BMW 3 Series": "BMW M4",
      "Mercedes-AMG GT": "Audi R8",
      "Tesla Roadster": "Mercedes-Benz",
      "Dodge Durango": "Jeep Wrangler",
    };
    if (previous[name])
      await query(
        "update cars set name=$1,kind=$2,fuel=$3,seats=$4 where name=$5 and images[1]=$6",
        [name, kind, fuel, seats, previous[name], src],
      );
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
  }
await db.end();
