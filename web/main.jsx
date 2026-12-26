import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  Fuel,
  Users,
  Gauge,
  X,
  Search,
  UserRound,
  MapPin,
  Plus,
  Bell,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
const money = (n) => "₹" + Number(n).toLocaleString("en-IN"),
  date = (d) =>
    new Date(d).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
const initial = (days) => {
  const d = new Date(Date.now() + days * 86400000);
  d.setHours(10, 0, 0, 0);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const toFile = (f) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(f);
  });
const fields = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
async function api(path, data) {
  const res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-sss": "1" },
    body: JSON.stringify(data),
  });
  const result = await res
    .json()
    .catch(() => ({ error: "Service unavailable" }));
  if (!res.ok) throw Error(result.error);
  return result;
}
const status = {
  held: "Reserved • awaiting payment",
  paid: "Paid • under review",
  approved: "Ready for pickup",
  active: "On the road",
  completed: "Returned",
  rejected: "Documents rejected",
  cancelled: "Cancelled",
  expired: "Hold expired",
  late_payment: "Late payment • refund due",
};
function App() {
  const [user, setUser] = useState(),
    [cars, setCars] = useState([]),
    [page, setPage] = useState("Explore"),
    [modal, show] = useState(),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [demo, setDemo] = useState(true);
  const [start, from] = useState(initial(1)),
    [end, until] = useState(initial(3)),
    [filter, setFilter] = useState({}),
    [trips, setTrips] = useState([]),
    [messages, setMessages] = useState([]),
    [selected, select] = useState(),
    [image, setImage] = useState(0),
    [searched, setSearched] = useState(false);
  const days = Math.ceil((Date.parse(end) - Date.parse(start)) / 86400000);
  const schedule = () => ({
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
  });
  async function run(fn) {
    fail("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function load(p) {
    if (p === "Explore") {
      setCars(await api("fleet"));
      setSearched(false);
    }
    if (p === "Manage fleet") setCars(await api("fleet?all=1"));
    if (p === "Trips") setTrips(await api("bookings"));
    setPage(p);
    show(null);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    run(async () => {
      setUser(await api("auth/me"));
      setDemo((await api("payments/mode")).demo);
      await load("Explore");
    });
    const escape = (e) => {
      if (e.key === "Escape") {
        show(null);
        fail("");
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function go(p) {
    if (!user && p !== "Explore") return show("Sign in");
    run(() => load(p));
  }
  const visible = cars
    .filter(
      (c) =>
        ["fuel", "gear", "kind", "seats"].every(
          (k) => !filter[k] || String(c[k]) === filter[k],
        ) &&
        (!filter.price || c.price <= Number(filter.price)),
    )
    .sort((a, b) =>
      filter.sort === "Lowest price"
        ? a.price - b.price
        : filter.sort === "Highest price"
          ? b.price - a.price
          : 0,
    );
  async function payment(id) {
    const order = await api("payments/order", { id });
    const verify = async (data) => {
      await api("payments/verify", { ...data, id });
      await load("Trips");
    };
    if (order.demo) return verify({});
    if (!window.Razorpay)
      await new Promise((ok, bad) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = ok;
        script.onerror = () => bad(Error("Cannot load Razorpay"));
        document.body.appendChild(script);
      });
    new window.Razorpay({
      ...order,
      currency: "INR",
      name: "SSS Cars",
      handler: (data) => run(() => verify(data)),
    }).open();
  }
  const total = (k) =>
    money(
      trips
        .filter((t) => t.status === "completed")
        .reduce((a, t) => a + t[k], 0),
    );
  return (
    <>
      <header>
        <nav>
          <button className="brand" onClick={() => go("Explore")}>
            <i />
            SSS <em>Cars</em>
          </button>
          <button
            className={page === "Explore" ? "on" : ""}
            onClick={() => go("Explore")}
          >
            Explore
          </button>
          <button
            className={page === "Trips" ? "on" : ""}
            onClick={() => go("Trips")}
          >
            {user?.admin ? "Bookings" : "My trips"}
          </button>
          {user?.admin ? (
            <button onClick={() => go("Manage fleet")}>Fleet</button>
          ) : (
            <button className="how" onClick={() => show("How it works")}>
              How it works
            </button>
          )}
          <span className="spacer" />
          {user && (
            <button
              aria-label="Notifications"
              onClick={() =>
                run(async () => {
                  setMessages(await api("notifications"));
                  show("Updates");
                })
              }
            >
              <Bell size={19} />
            </button>
          )}
          <button
            className="pill"
            aria-label={user ? "Profile" : "Sign in"}
            onClick={() => show(user ? "Profile" : "Sign in")}
          >
            <UserRound size={17} />
            {user?.name.split(" ")[0] || "Sign in"}
          </button>
        </nav>
      </header>
      {page === "Explore" ? (
        <>
          <div className="hero">
            <section>
              <small>
                <b /> SELF-DRIVE RENTALS
              </small>
              <h1>
                Your trip.
                <br />
                <em>Your rules.</em>
              </h1>
              <p>Pick your car, set your dates and hit the road.</p>
            </section>
          </div>
          <main>
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  setCars(
                    await api("fleet?" + new URLSearchParams(schedule())),
                  );
                  setSearched(true);
                  document
                    .getElementById("list")
                    .scrollIntoView({ behavior: "smooth" });
                });
              }}
            >
              <div>
                <MapPin />
                <label>
                  Pickup location<strong>Jaipur, Rajasthan</strong>
                </label>
              </div>
              <div>
                <CalendarDays />
                <label>
                  Pickup date & time
                  <input
                    type="datetime-local"
                    required
                    value={start}
                    onChange={(e) => {
                      from(e.target.value);
                      setSearched(false);
                    }}
                  />
                </label>
              </div>
              <div>
                <CalendarDays />
                <label>
                  Return date & time
                  <input
                    type="datetime-local"
                    required
                    value={end}
                    onChange={(e) => {
                      until(e.target.value);
                      setSearched(false);
                    }}
                  />
                </label>
              </div>
              <button className="primary">
                <Search size={19} />
                Search cars
              </button>
            </form>
            <div id="list" className="row">
              <h2>
                {searched ? "Available cars" : "Explore our fleet"}{" "}
                <sup>{visible.length}</sup>
              </h2>
              <button className="outline" onClick={() => show("Filters")}>
                <SlidersHorizontal size={17} />
                Filters
              </button>
            </div>
            <div className="chips">
              {["All cars", ...new Set(cars.map((c) => c.kind))].map(
                (kind, i) => (
                  <button
                    key={kind}
                    className={
                      (filter.kind || "All cars") === kind ? "chosen" : ""
                    }
                    onClick={() =>
                      setFilter({ ...filter, kind: i ? kind : "" })
                    }
                  >
                    {kind}
                  </button>
                ),
              )}
              <select
                aria-label="Sort cars"
                value={filter.sort || ""}
                onChange={(e) => setFilter({ ...filter, sort: e.target.value })}
              >
                <option value="">Recommended</option>
                <option>Lowest price</option>
                <option>Highest price</option>
              </select>
            </div>
            {!visible.length && (
              <p>No cars match. Try different dates or filters.</p>
            )}
            <div className="grid">
              {visible.map((c) => (
                <button
                  className="card"
                  key={c.id}
                  onClick={() => {
                    select(c);
                    setImage(0);
                    show("Car details");
                  }}
                >
                  <img src={c.images[0]} alt={c.name} />
                  <span className="tag">{c.kind}</span>
                  <article>
                    <h3>{c.name}</h3>
                    <Specs c={c} />
                    <div className="row price">
                      <div>
                        <strong>{money(c.price)}</strong> / day
                      </div>
                      <i>
                        <ArrowUpRight size={19} />
                      </i>
                    </div>
                  </article>
                </button>
              ))}
            </div>
          </main>
        </>
      ) : page === "Manage fleet" ? (
        <main>
          <div className="row">
            <h2>Manage fleet</h2>
            <button
              className="primary"
              onClick={() => {
                select({});
                show("Add car");
              }}
            >
              <Plus />
              Add car
            </button>
          </div>
          {cars.map((c) => (
            <article key={c.id} className="box row">
              <img className="thumb" src={c.images[0]} />
              <div>
                <h3>{c.name}</h3>
                {money(c.price)} / day · {c.state}
              </div>
              <button
                className="outline"
                onClick={() => {
                  select(c);
                  show("Edit car");
                }}
              >
                Edit
              </button>
            </article>
          ))}
        </main>
      ) : (
        <main>
          <div className="row">
            <h2>{user?.admin ? "Bookings" : "My trips"}</h2>
            <button className="outline" onClick={() => go("Trips")}>
              Refresh
            </button>
          </div>
          {user?.admin && (
            <div className="box">
              {trips.length} bookings ·{" "}
              {trips.filter((t) => t.status === "active").length} active ·{" "}
              {total("rent")} completed rental revenue · {total("fee")}{" "}
              deductions
            </div>
          )}
          {!trips.length && <p>No bookings yet.</p>}
          {trips.map((t) => (
            <Trip
              key={t.id}
              {...{
                t,
                run,
                demo,
                payment,
                admin: user?.admin,
                reload: () => load("Trips"),
              }}
            />
          ))}
        </main>
      )}
      <footer>
        SSS Cars · Jaipur {demo && " · Demo mode — use sample documents only"}
      </footer>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show(null);
          }}
        >
          <section role="dialog" aria-modal="true" className="modal">
            <div className="row">
              <h3>{modal}</h3>
              <button aria-label="Close" onClick={() => show(null)}>
                <X />
              </button>
            </div>
            {["Sign in", "Create account", "Profile"].includes(modal) && (
              <form
                onSubmit={(e) => {
                  const data = fields(e);
                  run(async () => {
                    if (user) {
                      await api("auth/profile", data);
                      setUser(await api("auth/me"));
                    } else
                      setUser(
                        await api(
                          "auth/" +
                            (modal === "Sign in" ? "login" : "register"),
                          data,
                        ),
                      );
                    show(
                      selected?.id && page === "Explore" ? "Car details" : null,
                    );
                  });
                }}
              >
                {modal !== "Sign in" && (
                  <label>
                    Full name
                    <input required name="name" defaultValue={user?.name} />
                  </label>
                )}
                {!user ? (
                  <>
                    <label>
                      Email
                      <input type="email" name="email" required />
                    </label>
                    <label>
                      Password
                      <input
                        type="password"
                        name="password"
                        placeholder="10 characters minimum"
                        minLength="10"
                        required
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <p>{user.email}</p>
                    <label>
                      SMS updates (optional, include country code)
                      <input
                        type="tel"
                        name="phone"
                        placeholder="+91…"
                        defaultValue={user.phone || ""}
                      />
                    </label>
                    <p>
                      Save your number to opt into booking alerts. Clear it to
                      opt out.
                    </p>
                  </>
                )}
                <button className="primary">
                  {user ? "Save changes" : modal}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    user
                      ? run(async () => {
                          await api("auth/logout", {});
                          setUser(null);
                          select(null);
                          await load("Explore");
                        })
                      : show(modal === "Sign in" ? "Create account" : "Sign in")
                  }
                >
                  {user
                    ? "Sign out"
                    : modal === "Sign in"
                      ? "Create account"
                      : "Sign in"}
                </button>
              </form>
            )}
            {modal === "How it works" && (
              <>
                <p>
                  1. Choose a car and pickup time in Jaipur. A reservation holds
                  it for 15 minutes.
                </p>
                <p>
                  2. Upload your driving licence and photo ID. Pay the rental
                  and refundable deposit.
                </p>
                <p>
                  3. Check My trips for approval. Bring both originals to
                  pickup. Return the car for inspection and deposit settlement.
                </p>
              </>
            )}
            {modal === "Updates" &&
              (messages.length ? (
                messages.map((m) => (
                  <p key={m.id}>
                    {m.booking.slice(0, 8)} · {status[m.status]}
                    <br />
                    {date(m.created)}
                  </p>
                ))
              ) : (
                <p>No updates yet.</p>
              ))}
            {modal === "Filters" && (
              <form
                onSubmit={(e) => {
                  setFilter({ ...filter, ...fields(e) });
                  show(null);
                }}
              >
                {["fuel", "gear", "seats"].map((k) => (
                  <label key={k}>
                    {k === "gear" ? "Transmission" : k}
                    <select name={k} defaultValue={filter[k]}>
                      <option value="">Any</option>
                      {[...new Set(cars.map((c) => c[k]))].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Maximum daily price
                  <input
                    type="number"
                    name="price"
                    min="1"
                    defaultValue={filter.price}
                  />
                </label>
                <button className="primary">Apply filters</button>
                <button
                  type="button"
                  onClick={() => {
                    setFilter({});
                    show(null);
                  }}
                >
                  Clear all
                </button>
              </form>
            )}
            {modal === "Car details" && (
              <>
                <img className="detail" src={selected.images[image]} />
                {selected.images.length > 1 && (
                  <button
                    onClick={() =>
                      setImage((image + 1) % selected.images.length)
                    }
                  >
                    Next photo <ChevronRight />
                  </button>
                )}
                <h2>{selected.name}</h2>
                <Specs c={selected} />
                <p>
                  {date(start)} → {date(end)}
                </p>
                <p>
                  {money(selected.price)} × {days} days +{" "}
                  {money(selected.deposit)} refundable deposit
                </p>
                <h3>Total {money(selected.price * days + selected.deposit)}</h3>
                <p>
                  Each started 24 hours counts as one day. Cancel before
                  handover for a full refund. Inspection deductions may apply.
                </p>
                <button
                  disabled={user?.admin || !(days > 0)}
                  className="primary"
                  onClick={() =>
                    user
                      ? run(async () => {
                          await api("bookings", {
                            car: selected.id,
                            ...schedule(),
                          });
                          await load("Trips");
                        })
                      : show("Sign in")
                  }
                >
                  {user?.admin
                    ? "Customer account required"
                    : user
                      ? "Reserve for 15 minutes"
                      : "Sign in to reserve"}{" "}
                  <ArrowRight />
                </button>
              </>
            )}
            {["Add car", "Edit car"].includes(modal) && (
              <form
                onSubmit={(e) => {
                  const files = [...e.target.uploads.files],
                    data = fields(e);
                  run(async () => {
                    await api("fleet", {
                      ...data,
                      id: selected.id,
                      seats: +data.seats,
                      price: +data.price,
                      deposit: +data.deposit,
                      uploads: await Promise.all(files.map(toFile)),
                    });
                    await load("Manage fleet");
                  });
                }}
              >
                {Object.entries({
                  name: "Unique vehicle name",
                  kind: "Body type",
                  gear: "Transmission",
                  fuel: "Fuel",
                  seats: "Seats",
                  price: "Daily rent (₹)",
                  deposit: "Deposit (₹)",
                }).map(([k, label]) => (
                  <label key={k}>
                    {label}
                    <input
                      name={k}
                      required
                      type={
                        ["seats", "price", "deposit"].includes(k)
                          ? "number"
                          : "text"
                      }
                      defaultValue={selected[k]}
                    />
                  </label>
                ))}
                <label>
                  Status
                  <select name="state" defaultValue={selected.state}>
                    <option>available</option>
                    <option>maintenance</option>
                    <option>removed</option>
                  </select>
                </label>
                <label>
                  Replace photos (up to 6)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    name="uploads"
                    multiple
                    required={!selected.id}
                  />
                </label>
                <button className="primary">Save vehicle</button>
              </form>
            )}
          </section>
        </div>
      )}
      {busy && <div className="wait">Working…</div>}
      {error && (
        <button className="error" onClick={() => fail("")}>
          {error}
          <X size={18} />
        </button>
      )}
    </>
  );
}
function Specs({ c }) {
  return (
    <div className="spec">
      <Gauge />
      {c.gear}
      <Fuel />
      {c.fuel}
      <Users />
      {c.seats} seats
    </div>
  );
}
function Trip({ t, run, demo, payment, admin, reload }) {
  const { id, status: state } = t;
  const act = (action, data = {}) =>
    run(async () => {
      await api("bookings/" + id, { action, ...data });
      await reload();
    });
  const pay = () => run(() => payment(id));
  return (
    <article className="box">
      <div className="row">
        <img className="thumb" src={t.image} />
        <div>
          <h3>{t.name}</h3>#{id.slice(0, 8)} · {money(t.rent + t.deposit)}
        </div>
        <strong>{status[state]}</strong>
      </div>
      <p>
        {date(t.start_at)} → {date(t.end_at)} · Jaipur
      </p>
      {admin && (
        <p>
          {t.driver} · {t.email}
          <br />
          {t.payment_id}
        </p>
      )}
      {t.notes && (
        <p>
          {t.notes} · Deduction {money(t.fee)}
        </p>
      )}
      {state === "held" && !admin && (
        <>
          <p>
            Finish by {date(t.expires)}.{" "}
            {demo
              ? "Demo only. Upload sample images, never real IDs."
              : "Upload JPEG, PNG or WebP images."}
          </p>
          {t.docs === 2 ? (
            <button className="primary" onClick={pay}>
              {demo ? "Simulate payment" : "Pay with Razorpay"}
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                const data = fields(e);
                run(async () => {
                  await api("documents/" + id, {
                    licence: await toFile(data.licence),
                    identity: await toFile(data.identity),
                  });
                  await reload();
                });
              }}
            >
              <label>
                Driving licence
                <input
                  required
                  type="file"
                  name="licence"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
              <label>
                Photo ID
                <input
                  required
                  type="file"
                  name="identity"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
              <button className="primary">
                <ShieldCheck />
                Submit documents
              </button>
            </form>
          )}
        </>
      )}
      {state === "approved" && (
        <p>Bring your original licence and ID to pickup.</p>
      )}
      <div className="actions">
        {admin && ["paid", "approved"].includes(state) && (
          <>
            {["licence", "identity"].map((k) => (
              <a
                target="_blank"
                rel="noreferrer"
                key={k}
                href={"/api/documents/" + id + "/" + k}
              >
                View {k}
              </a>
            ))}
            {state === "paid" ? (
              <>
                <button className="primary" onClick={() => act("approve")}>
                  Approve
                </button>
                <button
                  onClick={() => {
                    const notes = prompt("Reason for rejection");
                    if (notes) act("reject", { notes });
                  }}
                >
                  Reject
                </button>
              </>
            ) : (
              <button
                className="primary"
                onClick={() =>
                  confirm(
                    "Checked original licence and ID, and ready to hand over?",
                  ) && act("handover", { originals: true })
                }
              >
                Verify originals & hand over
              </button>
            )}
          </>
        )}
        {admin && state === "active" && (
          <form
            onSubmit={(e) => {
              const data = fields(e);
              act("complete", { notes: data.notes, fee: Number(data.fee) });
            }}
          >
            <label>
              Inspection notes
              <input required name="notes" />
            </label>
            <label>
              Deduction (₹)
              <input
                required
                type="number"
                min="0"
                max={t.deposit}
                defaultValue="0"
                name="fee"
              />
            </label>
            <button className="primary">Confirm return</button>
          </form>
        )}
        {["held", "paid", "approved"].includes(state) && (
          <button
            className="outline"
            onClick={() => confirm("Cancel this booking?") && act("cancel")}
          >
            Cancel booking
          </button>
        )}
        {t.refund_due > 0 && (
          <>
            <p>
              Refund {money(t.refund_due)} · {t.refund_status || "due"}{" "}
              {t.refund_id}
            </p>
            {admin && !t.refund_status && (
              <button
                className="primary"
                onClick={() =>
                  confirm("Issue refund?") &&
                  run(async () => {
                    await api("payments/refund", { id });
                    await reload();
                  })
                }
              >
                Issue refund
              </button>
            )}
            {admin && t.refund_id && !demo && (
              <button
                onClick={() =>
                  run(async () => {
                    await api("payments/check", { id });
                    await reload();
                  })
                }
              >
                Check refund
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
createRoot(document.getElementById("root")).render(<App />);
