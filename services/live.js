import { WebSocketServer, WebSocket } from "ws";
import { request } from "node:http";
import jwt from "jsonwebtoken";
import { env, db, query } from "../lib.js";

// Only the gateway can supply the verified identity to the internal upgrade.
export function proxyLive(server) {
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    try {
      if (
        req.url !== "/live" ||
        !["http://" + req.headers.host, "https://" + req.headers.host].includes(
          req.headers.origin,
        )
      )
        throw Error();
      const user = jwt.verify(
        req.headers.cookie?.match(/(?:^|; *)session=([^;]+)/)?.[1],
        env.JWT_KEY,
      );
      const upstream = request({
        hostname: "bookings",
        port: 3000,
        path: "/live",
        headers: {
          "x-user": JSON.stringify(user),
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-version": "13",
          "sec-websocket-key": req.headers["sec-websocket-key"],
        },
      });
      upstream.on("upgrade", (response, peer, extra) => {
        peer.on("error", () => socket.destroy());
        socket.on("close", () => peer.destroy());
        peer.on("close", () => socket.destroy());
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " +
            response.headers["sec-websocket-accept"] +
            "\r\n\r\n",
        );
        if (extra.length) socket.write(extra);
        if (head.length) peer.write(head);
        peer.pipe(socket).pipe(peer);
      });
      upstream.on("error", () => socket.destroy());
      upstream.on("response", () => socket.destroy());
      upstream.end();
    } catch {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    }
  });
}
const projection = `select a.*,c.name,u.name as driver,m.body,m.created as sent from alerts a join bookings b on a.booking=b.id join cars c on b.car=c.id join users u on b.customer=u.id left join chat m on a.message_id=m.id`;
export async function live(app, sendChat) {
  const listener = await db.connect();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 12000 });
  const send = (ws, data) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
  };
  listener.on("error", () => process.exit(1));
  listener.on("notification", async ({ payload }) => {
    try {
      const [event] = await query(projection + " where a.id=$1", [payload]);
      for (const ws of sockets.clients)
        if (ws.user.id === event.recipient) send(ws, { type: "alert", event });
    } catch (e) {
      console.error(e.message);
      for (const ws of sockets.clients) ws.close(1011);
    }
  });
  await listener.query("listen sss_alerts");
  app.get("/api/bookings/alerts", async (r, s) =>
    s.json(
      await query(
        projection + " where a.recipient=$1 order by a.id desc limit 100",
        [r.user.id],
      ),
    ),
  );
  app.post("/api/bookings/alerts", async (r, s) => {
    await query(
      "update alerts set seen=true where recipient=$1 and id=any($2::bigint[])",
      [r.user.id, r.body.ids],
    );
    s.json({});
  });
  app.locals.upgrade = (req, socket, head) => {
    if (req.url !== "/live" || !req.headers["x-user"]) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const user = (ws.user = JSON.parse(req.headers["x-user"]));
      ws.alive = true;
      ws.on("pong", () => (ws.alive = true));
      ws.on("error", () => ws.terminate());
      const expiry = setTimeout(
        () => ws.close(4001, "Session expired"),
        Math.max(1, user.exp * 1000 - Date.now()),
      );
      ws.on("close", () => clearTimeout(expiry));
      let last = 0;
      ws.on("message", async (bytes) => {
        let ref;
        try {
          const data = JSON.parse(bytes);
          ref = data.ref;
          if (Date.now() - last < 250)
            throw Object.assign(Error("Slow down"), { status: 429 });
          last = Date.now();
          const row = await sendChat(user, data.booking, data.message);
          send(ws, { type: "ack", ref, row });
        } catch (e) {
          send(ws, {
            type: "ack",
            ref,
            error: e.status ? e.message : "Message could not be sent",
          });
        }
      });
      send(ws, { type: "ready" });
    });
  };
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 25000);
  app.locals.shutdown = async () => {
    clearInterval(heartbeat);
    for (const ws of sockets.clients) ws.close(1001);
    listener.release(true);
  };
}
