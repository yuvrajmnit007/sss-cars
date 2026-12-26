import { useEffect, useState } from "react";
export const bus = new EventTarget();
const emit = (type, detail) =>
  bus.dispatchEvent(new CustomEvent(type, { detail }));
let socket;
const pending = new Map();
export const titles = {
  requested: "New booking request",
  message: "New customer message",
  reply: "SSS Cars replied",
  approved: "Booking confirmed",
  documents: "Documents uploaded",
  rejected: "Request declined",
  cancelled: "Booking cancelled",
  expired: "Request expired",
  active: "Car handed over",
  completed: "Car returned",
};
export function sendMessage(booking, message) {
  return new Promise((resolve, reject) => {
    if (socket?.readyState !== WebSocket.OPEN)
      return reject(Error("Chat is reconnecting. Please retry in a moment."));
    const ref = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(ref);
      reject(Error("Delivery not confirmed. Check the chat before retrying."));
    }, 12000);
    pending.set(ref, ({ row, error }) => {
      clearTimeout(timer);
      pending.delete(ref);
      if (error) reject(Error(error));
      else resolve(row);
    });
    socket.send(JSON.stringify({ booking, message, ref }));
  });
}
export function useLive(user, api) {
  const [online, setOnline] = useState(false),
    [alerts, setAlerts] = useState([]),
    [toast, notify] = useState(null);
  useEffect(() => {
    setAlerts([]);
    notify(null);
    setOnline(false);
    if (!user) return;
    let stop = false,
      retry,
      delay = 500,
      timeout;
    function connect() {
      const ws = (socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/live",
      ));
      ws.onmessage = ({ data }) => {
        if (stop || ws !== socket) return;
        const frame = JSON.parse(data);
        if (frame.type === "ack") {
          pending.get(frame.ref)?.(frame);
          return;
        }
        if (frame.type === "ready") {
          setOnline(true);
          delay = 500;
          emit("connected");
          api("bookings/alerts")
            .then((rows) => {
              if (!stop && socket === ws)
                setAlerts((prev) =>
                  [
                    ...prev.filter(
                      (a) => BigInt(a.id) > BigInt(rows[0]?.id || 0),
                    ),
                    ...rows,
                  ].slice(0, 100),
                );
            })
            .catch(() => ws.close());
          return;
        }
        const a = frame.event;
        if (!a) return;
        setAlerts((prev) =>
          [a, ...prev.filter((item) => item.id !== a.id)].slice(0, 100),
        );
        emit("update", a);
        notify(a);
        clearTimeout(timeout);
        timeout = setTimeout(() => notify(null), 6500);
        if (document.hidden && window.Notification?.permission === "granted") {
          try {
            new Notification(titles[a.kind], {
              body: a.name + " · #" + a.booking.slice(0, 6),
              tag: a.id,
            });
          } catch {}
        }
      };
      ws.onclose = (e) => {
        if (stop) return;
        setOnline(false);
        for (const done of pending.values())
          done({ error: "Connection lost. Check chat before resending." });
        if (e.code === 4001) {
          location.reload();
          return;
        }
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
      };
    }
    connect();
    return () => {
      stop = true;
      clearTimeout(timeout);
      clearTimeout(retry);
      socket?.close();
    };
  }, [user]);
  async function mark(rows) {
    const ids = rows.filter((a) => !a.seen).map((a) => a.id);
    if (ids.length) {
      await api("bookings/alerts", { ids });
      setAlerts((prev) =>
        prev.map((a) => (ids.includes(a.id) ? { ...a, seen: true } : a)),
      );
    }
  }
  return { online, alerts, toast, notify, mark };
}
