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
  MessageCircle,
  Phone,
  Mail,
  Camera,
  Send,
  Clock,
  Check,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
const money = (n) => "₹" + Number(n).toLocaleString("en-IN"),
  date = (d) =>
    new Date(d).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
const stamp = (value) => Date.parse(value + "+05:30");
const local = (value) => new Date(value + 19800000).toISOString().slice(0, 16);
const initial = (days) =>
  local(Date.now() + days * 86400000).slice(0, 10) + "T10:00";
const short = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
function slots(car, start, end) {
  const calendar = car.calendar || [];
  const busy = calendar.filter(
    (b) =>
      Date.parse(b.start_at) < stamp(end) &&
      Date.parse(b.end_at) > stamp(start),
  );
  const count = car.units - new Set(busy.map((b) => b.unit)).size;
  const duration = stamp(end) - stamp(start);
  let next = Infinity;
  for (let unit = 1; unit <= car.units; unit++) {
    let time = stamp(start);
    for (const b of calendar.filter((b) => b.unit === unit)) {
      if (Date.parse(b.start_at) >= time + duration) break;
      time = Math.max(time, Date.parse(b.end_at));
    }
    next = Math.min(next, time);
  }
  return { count, busy, next, duration };
}
const contacts = {
  phone: "+91 00000 00000",
  email: "hello@ssscars.example",
  instagram: "sss_cars_tonk_example",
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
  requested: "Awaiting confirmation",
  paid: "Review required",
  approved: "Confirmed",
  active: "On the road",
  completed: "Returned",
  rejected: "Declined",
  cancelled: "Cancelled",
  expired: "Expired",
};
import { bus, useLive, sendMessage, titles } from "./live.js";
import { estimate } from "./rates.js";
function Rates({ car }) {
  return (
    <div className="rates">
      {[
        ["Hourly", car.hourly],
        ["Day", car.daytime],
        ["Night", car.nightly],
        ["24 hours", car.price],
      ].map(([label, value]) => (
        <div key={label}>
          {label}
          <strong>{money(value)}</strong>
        </div>
      ))}
    </div>
  );
}
function Breakdown({ parts }) {
  return parts?.length ? (
    <div className="tariff">
      {parts
        .map((p) => p.count + " × " + p.label + " (" + money(p.rate) + ")")
        .join(" + ")}
    </div>
  ) : null;
}
function App() {
  const [user, setUser] = useState(),
    [cars, setCars] = useState([]),
    [page, setPage] = useState("Explore"),
    [modal, show] = useState(),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [counts, setCounts] = useState({}),
    [focus, setFocus] = useState(),
    [quantity, setQuantity] = useState(1);
  const { online, alerts, toast, notify, mark } = useLive(user, api);
  const unread = alerts.filter((a) => !a.seen).length;
  const [permission, permit] = useState(window.Notification?.permission);
  const [inboxVersion, resetInbox] = useState(0);
  const viewAlert = (a) =>
    run(async () => {
      notify(null);
      await mark([a]);
      resetInbox((v) => v + 1);
      setFocus(a.booking);
      await load("Trips");
    });
  const phoneRef = React.useRef("");
  useEffect(() => {
    if (!user) return;
    let active = true,
      revision = 0;
    const sync = async () => {
      const current = ++revision;
      try {
        const [summary, list] = await Promise.all([
          api("bookings/counts"),
          page === "Trips" ? api("bookings") : null,
        ]);
        if (active && revision === current) {
          setCounts(summary);
          if (list) setTrips(list);
        }
      } catch (e) {
        if (active) fail(e.message);
      }
    };
    sync();
    bus.addEventListener("connected", sync);
    bus.addEventListener("update", sync);
    bus.addEventListener("refresh", sync);
    return () => {
      active = false;
      bus.removeEventListener("connected", sync);
      bus.removeEventListener("update", sync);
      bus.removeEventListener("refresh", sync);
    };
  }, [user, page]);
  useEffect(() => {
    if (page !== "Explore") return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const latest = await api("fleet");
        if (active) {
          setCars(latest);
          select((prev) => latest.find((c) => c.id === prev?.id));
        }
      } catch {}
    }, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [page]);

  const [start, from] = useState(initial(1)),
    [end, until] = useState(initial(3)),
    [filter, setFilter] = useState({}),
    [trips, setTrips] = useState([]),
    [selected, select] = useState(),
    [image, setImage] = useState(0),
    [searched, setSearched] = useState(false);
  const availability = selected?.units ? slots(selected, start, end) : {};
  const quote = selected?.units
    ? estimate(selected, stamp(start), stamp(end))
    : null;
  const days = Math.ceil((stamp(end) - stamp(start)) / 86400000);
  const schedule = () => ({
    start: new Date(stamp(start)).toISOString(),
    end: new Date(stamp(end)).toISOString(),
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
      const me = await api("auth/me");
      setUser(me);
      await load(me?.admin ? "Trips" : "Explore");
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
    .sort((a, b) => {
      if (searched) {
        const diff =
          Number(slots(b, start, end).count > 0) -
          Number(slots(a, start, end).count > 0);
        if (diff) return diff;
      }
      return filter.sort === "Lowest price"
        ? a.price - b.price
        : filter.sort === "Highest price"
          ? b.price - a.price
          : 0;
    });
  const badge = user?.admin ? counts.attention : counts.unread;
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
            {user?.admin ? "Requests" : "My trips"}
            {user && badge > 0 && <span className="badge">{badge}</span>}
          </button>
          {user?.admin ? (
            <button onClick={() => go("Manage fleet")}>Fleet</button>
          ) : (
            <button className="how" onClick={() => show("How it works")}>
              How it works
            </button>
          )}
          <a className="how" href="#contact">
            Contact
          </a>
          <span className="spacer" />
          {user && (
            <button
              aria-label="Notifications"
              className="bell"
              title={online ? "Live notifications" : "Reconnecting"}
              onClick={() => show("Updates")}
            >
              <Bell size={19} />
              {unread > 0 && <span>{unread}</span>}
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
                <b /> TONK / SELF-DRIVE RENTALS
              </small>
              <h1>
                Your trip.
                <br />
                <em>Your rules.</em>
              </h1>
              <p>Choose your dates and chat with our Tonk team.</p>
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
                  Pickup location<strong>Tonk, Rajasthan</strong>
                </label>
              </div>
              <div>
                <CalendarDays />
                <label>
                  Pickup · IST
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
                  Return · IST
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
                {searched ? "Availability for your dates" : "Explore our fleet"}{" "}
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
                    setQuantity(1);
                    setImage(0);
                    show("Car details");
                  }}
                >
                  <img src={c.images[0]} alt={c.name} />
                  <span className="tag">{c.kind}</span>
                  <article>
                    <h3>{c.name}</h3>
                    <Specs c={c} />
                    <Rates car={c} />
                    <Availability car={c} start={start} end={end} />

                    <div className="row price">
                      <div>
                        <strong>Check dates</strong>
                      </div>
                      <i>
                        <MessageCircle size={19} />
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
                <Rates car={c} />
                {c.units} vehicles · {c.state}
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
        <Inbox
          key={inboxVersion}
          {...{ trips, user, run, focus, setFocus, go }}
          reload={async () => setTrips(await api("bookings"))}
        />
      )}
      <footer id="contact">
        <section>
          <div>
            <h3>SSS Cars</h3>
            <p>Self-drive rentals in Tonk, Rajasthan</p>
            <button
              className="primary"
              onClick={() => {
                go("Explore");
                setTimeout(
                  () =>
                    document
                      .getElementById("list")
                      ?.scrollIntoView({ behavior: "smooth" }),
                  150,
                );
              }}
            >
              <MessageCircle size={18} />
              Choose a car to chat
            </button>
          </div>
          <div>
            <small>CONTACT US</small>
            <a href={"tel:" + contacts.phone.replaceAll(" ", "")}>
              <Phone />
              {contacts.phone}
            </a>
            <a href={"mailto:" + contacts.email}>
              <Mail />
              {contacts.email}
            </a>
          </div>
          <div>
            <small>INSTAGRAM</small>
            <a
              target="_blank"
              rel="noreferrer"
              href={"https://instagram.com/" + contacts.instagram}
            >
              <Camera />@{contacts.instagram}
              <ArrowUpRight />
            </a>
            <p>Sample contact details</p>
          </div>
        </section>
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
                    } else {
                      const me = await api(
                        "auth/" + (modal === "Sign in" ? "login" : "register"),
                        data,
                      );
                      setUser(me);
                      if (me.admin) return load("Trips");
                    }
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
                          setTrips([]);
                          setCounts({});
                          setFocus(null);
                          phoneRef.current = "";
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
                  1. Check Tonk pickup and return times. Each vehicle has its
                  own calendar.
                </p>
                <p>
                  2. Send your phone number and a message. You can request
                  multiple cars. Each request has a private conversation in My
                  trips.
                </p>
                <p>
                  3. Upload your licence and ID for review. Only a confirmed
                  booking reserves a car. Bring both originals at pickup.
                </p>
              </>
            )}
            {modal === "Updates" && (
              <>
                <div className="row">
                  <span className="hint">
                    {online ? "Connected" : "Reconnecting…"}
                  </span>
                  {unread > 0 && (
                    <button onClick={() => run(() => mark(alerts))}>
                      Mark all read
                    </button>
                  )}
                </div>
                {permission === "default" && (
                  <button
                    className="outline"
                    onClick={async () =>
                      permit(await Notification.requestPermission())
                    }
                  >
                    Enable browser alerts
                  </button>
                )}
                {!alerts.length && <p>No updates yet.</p>}
                {alerts.map((a) => (
                  <button
                    key={a.id}
                    className={"notice " + (a.seen ? "" : "fresh")}
                    onClick={() => viewAlert(a)}
                  >
                    <strong>{titles[a.kind]}</strong>
                    <span>
                      {a.name} · #{a.booking.slice(0, 6)} · {date(a.created)}
                    </span>
                    {a.body && <span>{a.body}</span>}
                  </button>
                ))}
              </>
            )}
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
            {modal === "Car details" && selected && (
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
                <Rates car={selected} />
                <p>
                  Day 8 AM–8 PM · Night 8 PM–8 AM IST. Partial hours round up.
                  We apply the lowest combination for your dates.
                </p>
                <form
                  onSubmit={(e) => {
                    const data = fields(e);
                    if (!user) return show("Sign in");
                    run(async () => {
                      const list = await api("bookings", {
                        car: selected.id,
                        ...schedule(),
                        phone: data.phone,
                        message: data.message,
                        quantity,
                      });
                      phoneRef.current = data.phone;
                      setFocus(list[0].id);
                      select(null);
                      await load("Trips");
                    });
                  }}
                >
                  <div className="twocol">
                    <label>
                      Pickup · IST
                      <input
                        type="datetime-local"
                        required
                        value={start}
                        onChange={(e) => {
                          from(e.target.value);
                          setQuantity(1);
                        }}
                      />
                    </label>
                    <label>
                      Return · IST
                      <input
                        type="datetime-local"
                        required
                        value={end}
                        onChange={(e) => {
                          until(e.target.value);
                          setQuantity(1);
                        }}
                      />
                    </label>
                  </div>
                  <Availability car={selected} start={start} end={end} detail />
                  {availability.count === 0 &&
                    days > 0 &&
                    Number.isFinite(availability.next) && (
                      <button
                        className="outline"
                        type="button"
                        onClick={() => {
                          from(local(availability.next));
                          until(
                            local(availability.next + availability.duration),
                          );
                          setQuantity(1);
                        }}
                      >
                        Start {short(availability.next)} instead
                      </button>
                    )}
                  {availability.count > 0 &&
                    days > 0 &&
                    stamp(start) > Date.now() && (
                      <>
                        <label>
                          Number of cars
                          <select
                            value={quantity}
                            onChange={(e) => setQuantity(+e.target.value)}
                          >
                            {Array.from(
                              { length: availability.count },
                              (_, i) => (
                                <option key={i}>{i + 1}</option>
                              ),
                            )}
                          </select>
                        </label>
                        {quote ? (
                          <div>
                            <strong>
                              {money(quote.total * quantity)} estimated rent ·{" "}
                              {quantity} car(s)
                            </strong>
                            <Breakdown parts={quote.parts} />
                          </div>
                        ) : (
                          <p>Choose up to 90 days.</p>
                        )}
                        {user && !user.admin && (
                          <>
                            <label>
                              Contact number
                              <input
                                type="tel"
                                required
                                name="phone"
                                defaultValue={
                                  phoneRef.current || user.phone || ""
                                }
                                placeholder="+91 98765 43210"
                              />
                            </label>
                            <label>
                              Message the team
                              <textarea
                                required
                                name="message"
                                maxLength={1500}
                                defaultValue={
                                  "Hi, I’d like to book the " +
                                  selected.name +
                                  ". Can you confirm availability?"
                                }
                              />
                            </label>
                          </>
                        )}
                        <span className="hint">
                          Only admin confirmation reserves a car. Upload your
                          licence and ID in My trips after sending.
                        </span>
                        <button
                          className="primary"
                          disabled={
                            !quote ||
                            user?.admin ||
                            quantity > availability.count
                          }
                        >
                          <MessageCircle size={18} />
                          {user?.admin
                            ? "Customer account required"
                            : user
                              ? "Send request & chat"
                              : "Sign in to message"}
                        </button>
                      </>
                    )}
                </form>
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
                      hourly: +data.hourly,
                      daytime: +data.daytime,
                      nightly: +data.nightly,
                      units: +data.units,
                      uploads: await Promise.all(files.map(toFile)),
                    });
                    await load("Manage fleet");
                  });
                }}
              >
                {Object.entries({
                  name: "Model name",
                  kind: "Body type",
                  gear: "Transmission",
                  fuel: "Fuel",
                  seats: "Seats",
                  hourly: "Per hour (₹)",
                  daytime: "Day · 8 AM–8 PM (₹)",
                  nightly: "Night · 8 PM–8 AM (₹)",
                  price: "24 hours (₹)",
                  units: "Vehicles of this model (1–50)",
                }).map(([k, label]) => (
                  <label key={k}>
                    {label}
                    <input
                      name={k}
                      required
                      type={
                        [
                          "seats",
                          "hourly",
                          "daytime",
                          "nightly",
                          "price",
                          "units",
                        ].includes(k)
                          ? "number"
                          : "text"
                      }
                      defaultValue={selected[k] ?? (k === "units" ? 1 : "")}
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
      {toast && (
        <button
          className="liveToast"
          role="status"
          onClick={() => viewAlert(toast)}
        >
          <Bell size={19} />
          <div>
            <strong>{titles[toast.kind]}</strong>
            <span>
              {toast.name} · #{toast.booking.slice(0, 6)}
            </span>
          </div>
          <ChevronRight size={16} />
        </button>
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
function Availability({ car, start, end, detail }) {
  const { count, busy } = slots(car, start, end);
  const current = car.calendar.filter(
    (b) =>
      Date.parse(b.start_at) <= Date.now() && Date.parse(b.end_at) > Date.now(),
  );
  const highlight = busy[0] || current[0] || car.calendar[0];
  const valid = stamp(start) > Date.now() && stamp(start) < stamp(end);
  return (
    <div className="availability">
      <span className={valid && count ? "free" : "taken"}>
        <b />
        {!valid
          ? "Choose future dates"
          : count
            ? count + " of " + car.units + " available"
            : "Fully booked for these dates"}
      </span>
      {!detail && highlight && (
        <span>
          <Clock size={14} />
          {current.includes(highlight)
            ? "Booked till " + short(highlight.end_at)
            : "Booked " +
              short(highlight.start_at) +
              " – " +
              short(highlight.end_at)}
        </span>
      )}
      {detail && car.calendar.length > 0 && (
        <div className="calendar">
          <strong>Booked slots · IST</strong>
          {car.calendar.map((b, i) => (
            <span key={i}>
              Car {b.unit} ·{" "}
              {Date.parse(b.start_at) <= Date.now()
                ? "Booked till "
                : short(b.start_at) + " → "}
              {short(b.end_at)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
function Inbox({ trips, user, run, focus, setFocus, go, reload }) {
  const [filter, setFilter] = useState("All"),
    [search, setSearch] = useState("");
  const matches = trips.filter(
    (t) =>
      (filter === "All" ||
        (filter === "Pending" && t.status === "requested") ||
        (filter === "Unread" && t.unread) ||
        (filter === "Confirmed" && ["approved", "active"].includes(t.status)) ||
        (filter === "History" &&
          ["completed", "cancelled", "expired", "rejected"].includes(
            t.status,
          ))) &&
      [t.driver, t.email, t.phone, t.name, t.id]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const chosen = matches.find((t) => t.id === focus) || matches[0];
  useEffect(() => {
    if (chosen && chosen.id !== focus) setFocus(chosen.id);
  }, [chosen?.id, focus]);
  const active = trips.filter((t) => t.status === "active").length;
  const pending = trips.filter((t) => t.status === "requested").length;
  return (
    <main className="inbox">
      <div className="row">
        <h2>{user.admin ? "Booking requests" : "My trips"}</h2>
        <button
          className="outline"
          onClick={() => go(user.admin ? "Manage fleet" : "Explore")}
        >
          {user.admin ? "Manage fleet" : "+ Add another car"}
        </button>
      </div>
      <p>
        {pending} pending · {active} on the road ·{" "}
        {trips.filter((t) => t.unread).length} unread chats{" "}
        {user.admin &&
          " · " +
            trips.filter((t) => t.status === "completed").length +
            " returned"}
      </p>
      <div className="chips">
        {["All", "Pending", "Confirmed", "Unread", "History"].map((k) => (
          <button
            className={filter === k ? "chosen" : ""}
            key={k}
            onClick={() => setFilter(k)}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="workspace">
        <aside>
          <input
            type="search"
            placeholder="Search car, name or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {matches.map((t) => (
            <button
              key={t.id}
              className={"thread " + (chosen === t ? "selected" : "")}
              onClick={() => {
                setFocus(t.id);
                if (innerWidth < 770)
                  document
                    .querySelector(".conversation")
                    ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <img src={t.image} />
              <div>
                <strong>{user.admin ? t.driver : t.name}</strong>
                {t.unread > 0 && <span className="badge">{t.unread}</span>}
                <span>
                  {user.admin ? t.name + " · " : ""}
                  {short(t.start_at)}
                </span>
                <span>
                  {status[t.status] || t.status} · #{t.id.slice(0, 6)}
                </span>
                <span>{t.preview}</span>
              </div>
            </button>
          ))}
        </aside>
        {chosen ? (
          <Conversation
            key={chosen.id}
            {...{ t: chosen, admin: user.admin, run, reload }}
          />
        ) : (
          <div className="box">
            <h3>No matching requests</h3>
            <p>Choose a car to start a conversation, or check your filters.</p>
          </div>
        )}
      </div>
    </main>
  );
}
function Handover({ t, act }) {
  const [now, tick] = useState(Date.now);
  const opens = Date.parse(t.start_at) - 900000,
    closes = Date.parse(t.end_at);
  useEffect(() => {
    const boundary = now < opens ? opens : closes;
    if (now >= boundary) return;
    const timer = setTimeout(
      () => tick(Date.now()),
      Math.min(86400000, boundary - now + 100),
    );
    return () => clearTimeout(timer);
  }, [now, opens, closes]);
  if (now >= closes)
    return <p>Return time passed. Create a new booking for this trip.</p>;
  if (now < opens)
    return (
      <div className="schedule">
        <Clock size={18} /> Handover opens {date(opens)} IST, 15 minutes before
        pickup.
      </div>
    );
  return (
    <button
      className="primary"
      onClick={() =>
        confirm("Checked both original documents and ready to hand over?") &&
        act("handover", { originals: true })
      }
    >
      Verify originals & hand over
    </button>
  );
}
function Conversation({ t, admin, run, reload }) {
  const [chat, setChat] = useState([]),
    [draft, write] = useState(""),
    [problem, setProblem] = useState(""),
    [review, setReview] = useState("");
  const log = React.useRef();
  const path = "bookings/" + t.id,
    channel = path + "/chat";
  const pending = t.status === "requested" || t.status === "paid",
    open = pending || ["approved", "active"].includes(t.status);
  const act = (action, data = {}) =>
    run(async () => {
      await api(path, { action, ...data });
      bus.dispatchEvent(new Event("refresh"));
      setReview("");
      await reload();
    });
  useEffect(() => {
    let live = true;
    const sync = async () => {
      try {
        const rows = await api(channel);
        if (live) {
          setChat((prev) => (prev.length > rows.length ? prev : rows));
          setProblem("");
        }
      } catch (e) {
        if (live) setProblem(e.message);
      }
    };
    sync();
    function receive({ detail: a }) {
      if (a.booking === t.id && a.message_id)
        setChat((prev) =>
          prev.some((m) => m.id === a.message_id)
            ? prev
            : [
                ...prev,
                {
                  id: a.message_id,
                  body: a.body,
                  created: a.sent,
                  mine: false,
                },
              ].sort((x, y) => Number(x.id) - Number(y.id)),
        );
    }
    bus.addEventListener("connected", sync);
    bus.addEventListener("update", receive);
    return () => {
      live = false;
      bus.removeEventListener("connected", sync);
      bus.removeEventListener("update", receive);
    };
  }, [channel]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chat.length]);
  const read = async () => {
    if (chat.length && t.unread) {
      await api(channel, { read: chat.at(-1).id });
      await reload();
    }
  };
  return (
    <section className="conversation">
      <div className="carline">
        <img src={t.image} />
        <div>
          <h3>{t.name}</h3>
          <span>
            #{t.id.slice(0, 6)} · {money(t.rent)} estimated rent
          </span>
        </div>
        <strong>{status[t.status] || t.status}</strong>
      </div>
      <Breakdown parts={t.breakdown} />
      <p>Tonk, Rajasthan</p>
      <p className="period">
        <CalendarDays size={18} />
        {date(t.start_at)} → {date(t.end_at)} IST
      </p>
      {admin && (
        <div className="driver">
          <strong>{t.driver}</strong>
          {t.phone && (
            <a href={"tel:" + t.phone}>
              <Phone size={16} />
              {t.phone}
            </a>
          )}
          <a href={"mailto:" + t.email}>{t.email}</a>
          <span>Received {date(t.requested_at)}</span>
        </div>
      )}
      {t.status === "approved" && (
        <p>Assigned car #{t.unit} · Bring original licence and ID at pickup.</p>
      )}
      {t.handed_at && (
        <p>
          Car #{t.unit} handed over {date(t.handed_at)} IST
        </p>
      )}
      {t.notes && <p>{t.notes}</p>}
      <div className="row">
        <h3>{admin ? "Customer chat" : "Chat with SSS Cars"}</h3>
        {t.unread > 0 && <button onClick={() => run(read)}>Mark read</button>}
      </div>
      <div className="log" ref={log} role="log">
        {chat.map((m) => (
          <div key={m.id} className={m.mine ? "bubble mine" : "bubble"}>
            {m.body}
            <time>{short(m.created)}</time>
          </div>
        ))}
        {problem && <p>{problem}</p>}
      </div>
      {open && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const row = await sendMessage(t.id, draft);
              setChat((prev) =>
                prev.some((m) => m.id === row.id) ? prev : [...prev, row],
              );
              bus.dispatchEvent(new Event("refresh"));
              write("");

              await read();
            });
          }}
        >
          <input
            value={draft}
            onChange={(e) => write(e.target.value)}
            placeholder="Write a message…"
            maxLength={1500}
            required
          />
          <button className="primary" aria-label="Send message">
            <Send size={18} />
          </button>
        </form>
      )}
      {pending && (
        <div className="verification">
          <strong>
            <ShieldCheck size={18} /> Document review
          </strong>
          {!admin ? (
            <>
              <p>
                {t.docs === 2
                  ? "Both images submitted. Wait for admin confirmation."
                  : "Upload your licence and photo ID for confirmation. Keep documents out of chat."}
              </p>
              <details open={t.docs !== 2}>
                <summary>
                  {t.docs === 2 ? "Replace documents" : "Upload images"}
                </summary>
                <form
                  onSubmit={(e) => {
                    const data = fields(e);
                    run(async () => {
                      await api("documents/" + t.id, {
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
                  <button className="primary">Submit documents</button>
                </form>
              </details>
            </>
          ) : t.docs === 2 ? (
            <div className="actions">
              {["licence", "identity"].map((k) => (
                <a
                  key={k}
                  target="_blank"
                  rel="noreferrer"
                  href={"/api/documents/" + t.id + "/" + k}
                >
                  View {k} ↗
                </a>
              ))}
            </div>
          ) : (
            <p>Waiting for customer documents.</p>
          )}
        </div>
      )}
      <div className="actions">
        {admin && pending && (
          <>
            <button
              className="primary"
              disabled={t.docs !== 2}
              onClick={() =>
                confirm(
                  "Documents verified? Confirm this booking and assign an available car?",
                ) && act("approve")
              }
            >
              <Check size={16} />
              Confirm booking
            </button>
            <button className="outline" onClick={() => setReview("reject")}>
              Decline
            </button>
          </>
        )}
        {admin && t.status === "approved" && <Handover t={t} act={act} />}
        {admin && t.status === "active" && (
          <button className="primary" onClick={() => setReview("complete")}>
            Record return
          </button>
        )}
        {((!admin && pending) || t.status === "approved") && (
          <button
            className="outline"
            onClick={() => confirm("Cancel this request?") && act("cancel")}
          >
            Cancel {pending ? "request" : "booking"}
          </button>
        )}
      </div>
      {review && open && (
        <form onSubmit={(e) => act(review, fields(e))}>
          <label>
            {review === "reject" ? "Reason for declining" : "Inspection notes"}
            <input name="notes" required maxLength={499} />
          </label>
          <button>Submit</button>
        </form>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);
