# SSS Cars

A single-operator self-drive rental application with a React storefront and Node.js services. The demo uses Tonk, INR, sample prices and illustrative Unsplash photographs. Use synthetic documents only.

## Start locally

Use Node 22.12+ and Docker Compose with a running engine. On a fresh checkout run

```sh
node setup.js
docker compose up -d --build --wait
```

Open [localhost:8080](http://localhost:8080). Create a customer account with **Sign in → Create account**. The administrator uses the same sign-in form with ADMIN_EMAIL and ADMIN_PASSWORD from the generated local .env. Keep that file private and backed up. setup.js refuses to overwrite it. The migration creates the administrator once. Editing the password in .env later does not change the existing account.

Stop with `docker compose down`. Named volumes preserve records. Use `docker compose logs -f notifications` for event delivery diagnostics. The app binds to loopback. Only the gateway has a published port.

## Booking and chat

1. In **Fleet**, the manager creates one listing per model and sets the number of matching vehicles. Vehicle numbers are stable within a listing. Set the count to two for two identical cars. New local demo installations seed a two-car BMW listing. Existing inventories are preserved. Adding units is allowed with bookings open. Resolve all open requests and trips before reducing stock or removing the model.
2. Choose pickup and return times in IST. Cards show how many cars can cover the entire interval. Occupied listings remain visible. Open one to see booked periods or move the trip to the next free period of the same length. Return time is exclusive. Rental duration is limited to 90 days.
3. Sign in, choose quantity, enter an Indian mobile number and message the manager. For multiple models use **Add another car**. Each vehicle gets a separate conversation and decision. Requests do not hold inventory. Other customers may still request those dates.
4. In **My trips**, send follow-ups and upload both licence and ID photos. Each request needs its own images. Use JPEG, WebP or PNG under 16 MB total including encoding. Only the manager can retrieve the uploaded files. Avoid sensitive information in chat.
5. Admin sign-in opens **Requests**. Authenticated WebSocket events refresh requests and deliver messages and alerts. Search by phone, customer, car or request number. Review documents and confirm or decline. On approval the server locks the model, finds an available unit and checks a database exclusion constraint. If another manager took the last slot, discuss new dates with the customer and submit a new request. Unresolved requests expire at the scheduled end.
6. Verify both originals from 15 minutes before pickup until scheduled return. Record inspection notes at return. Customers can cancel before handover. Completed conversations remain readable. The app does not collect or record payments.

The footer contact placeholders live in the contacts object in web/main.jsx. Set the real phone, email and Instagram handle and remove the sample notice before launch. Existing demo data may include synthetic test requests and previous booking statuses. Historical database fields are retained. Upgrade an older running stack using `docker compose up -d --build --wait --remove-orphans` to retire the former checkout service. Back up the database before upgrading.

## Tonk rates and alerts

Pickup is in Tonk, Rajasthan. Fleet → Edit lets an admin set four INR rates. Day covers 08:00–20:00 IST and night covers 20:00–08:00 IST. Hourly and 24-hour blocks start at the current point of the trip. Each started block is charged in full. A day or night pass covers the remainder of that fixed window. The server computes the least expensive combination and stores the per-car estimate at request time. Existing bookings retain their previous quote. Initial sample hourly, day and night rates are 10%, 65% and 55% of the 24-hour price, rounded up to whole rupees.

The gateway accepts same-origin WebSocket upgrades at /live with a signed session cookie. Preserve Host, Upgrade and Connection headers and allow long-lived connections in any reverse proxy. Postgres commits alert records with booking, document and chat updates. LISTEN/NOTIFY signals each booking service replica to deliver events only to the recipient. The bell shows the latest 100 alerts and reconnect reloads chat history. Desktop alerts are opt-in for supported browsers with the site open in the background. A closed browser has no push subscription.

## Service design

The gateway serves Vite's build, verifies an HTTP-only JWT cookie, enforces Redis-backed per-IP limits and forwards requests to private Express services. Keep the internal network private because services trust identity forwarded by the gateway.

| Route | Owner |
| --- | --- |
| /api/auth | Registration, scrypt passwords, sessions, customer profile |
| /api/fleet | Admin inventory, photos, 45-second Redis catalog cache, date search |
| /api/bookings | Private chat, inbox counts, PostgreSQL unit calendars, approval, handover and return |
| /api/documents | Image validation, re-encoding and AES-GCM encryption with DOC_KEY |
| /api/notifications | Kafka outbox publisher, consumer, customer inbox and optional delivery |

Services share a PostgreSQL schema and a Docker image. Every status transition creates an outbox record in the same transaction. Kafka partitions on booking ID. The inbox deduplicates by event ID. An external notification may repeat after a crash. The notifications health check waits for group membership. Gateway /health checks Redis connectivity only.

## External integrations

Use DEMO=false with a clean production database to skip sample seeding. Switching the flag does not erase existing records. Set SECURE_COOKIE=true behind HTTPS. Chat and the customer inbox work without an external provider.

Set SMTP_URL and MAIL_FROM for email. SMS_URL accepts a custom HTTPS relay with an Authorization Bearer SMS_TOKEN header and JSON fields to, text and eventId. Customers opt in through Profile. Verify ownership and consent before enabling outbound channels. Failed sends retry at ten-minute intervals for up to 24 hours. No outbound provider is needed for the in-app inbox.

## Validation

Use a disposable local demo with the gateway on port 8080. These commands create sample users, bookings, uploads and soft-removed vehicles that remain in the database. The browser test requires installed Chrome. Give the gateway a minute between repeated runs to reset rate limits.

```sh
npm ci
npm run build
npm test
npm run smoke
npm run load
```

The suite races three approvals for two identical vehicles. It checks private chat access, admin-only approval, multiple vehicles per account, adjacent time slots, document access, handover, return, cancellation and Kafka delivery. Chrome uses separate customer, manager and visitor contexts. The short load check issues 200 availability queries across 20 clients. Use a dedicated local test database and leave outbound providers disabled during tests.

## Before public deployment

- Confirm pricing, location, rental terms, insurance, original-document procedures, cancellation rules. Replace illustrative vehicle photos. Add retention and deletion workflows for identity records and restrict and audit document access.
- Use managed secrets and key rotation, HTTPS, isolated service credentials, authenticated internal traffic, admin MFA, verified contacts, session revocation, abuse protection and a security review. Replace the static single-host gateway setup with a load balancer and validated proxy IP handling before scaling.
- Configure backups and restore drills, durable replicated infrastructure, indexed pagination, monitoring and alerting. Compose runs one PostgreSQL instance, Redis instance and Kafka broker. Benchmark realistic mixed traffic and failure recovery against a defined latency and availability target.
- Test notification delivery, message retention, document review processes, overdue returns and support coverage before launch.
