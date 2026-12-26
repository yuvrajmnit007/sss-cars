# SSS Cars

A single-operator self-drive rental application with a React storefront and Node.js services. The demo uses Jaipur, INR, sample prices and illustrative Unsplash photographs. Use synthetic documents only.

## Start locally

Use Node 22.12+ and Docker Compose with a running engine. On a fresh checkout run

```sh
node setup.js
docker compose up -d --build --wait
```

Open [localhost:8080](http://localhost:8080). Create a customer account with **Sign in → Create account**. The administrator uses the same sign-in form with ADMIN_EMAIL and ADMIN_PASSWORD from the generated local .env. Keep that file private and backed up. setup.js refuses to overwrite it. The migration creates the administrator once. Editing the password in .env later does not change the existing account.

Stop with `docker compose down`. Named volumes preserve records. Use `docker compose logs -f notifications` for event delivery diagnostics. The app binds to loopback. Only the gateway has a published port.

## Try a trip

1. Choose future pickup and return times in the browser's local time zone. For a handover walkthrough pick a time five minutes ahead. Each started 24-hour period costs one day, up to 90 days.
2. Reserve a vehicle. The database blocks overlapping active reservations, including holds. A hold expires after 15 minutes. Upload two sample JPEG, PNG or WebP files under 16 MB combined including base64 overhead. Simulate payment.
3. In a separate browser profile sign in as admin. Review the licence and ID in Bookings. Reject with a reason or approve. A rejection or pre-handover cancellation creates a full refund due.
4. Verify both originals from 15 minutes before pickup until scheduled return. Confirm handover. Record inspection notes at return, deduct at most the deposit and issue any outstanding refund. Refunds require admin action.
5. Manage unique vehicles through Fleet. Upload up to six photos together. Updates replace the gallery when new images are selected. Maintenance and removal require resolving open trips. Removed cars remain in history. Booking totals use the reserved price.

## Service design

The gateway serves Vite's build, verifies an HTTP-only JWT cookie, enforces Redis-backed per-IP limits and forwards requests to private Express services. Keep the internal network private because services trust identity forwarded by the gateway.

| Route | Owner |
| --- | --- |
| /api/auth | Registration, scrypt passwords, sessions, customer profile |
| /api/fleet | Admin inventory, photos, 45-second Redis catalog cache, date search |
| /api/bookings | PostgreSQL range exclusion, holds, review, handover and return |
| /api/documents | Image validation, re-encoding and AES-GCM encryption with DOC_KEY |
| /api/payments | Orders, checkout verification, capture webhooks and refunds |
| /api/notifications | Kafka outbox publisher, consumer, customer inbox and optional delivery |

Services share a PostgreSQL schema and a Docker image. Every status transition creates an outbox record in the same transaction. Kafka partitions on booking ID. The inbox deduplicates by event ID. An external notification may repeat after a crash. The notifications health check waits for group membership. Gateway /health checks Redis connectivity only.

## External integrations

Use a separate fresh environment for provider testing. Keep DEMO=true on the local demo. Never expose it publicly. DEMO=false disables payment simulation and initial seed creation. Switching modes will not remove existing fixtures. Set SECURE_COOKIE=true behind HTTPS. Supply RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET in the test environment. Start with Razorpay test keys and automatic capture. Register payment.captured at the public HTTPS path /api/payments/webhook. Verify [Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/) before accepting money.

The server creates orders in paise, checks checkout signatures against the stored order, fetches payment details, and checks amount, currency and capture status. A late payment creates a refund due without reviving the reservation. Refund attempts are locked before contacting the provider. If the status reads reconcile, check the provider ledger against the payment ID before manually reconciling the record. Never blindly retry a potentially successful refund.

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

The integration suite races 24 reservations, checks role boundaries and document access, payment replay, handover rules, inspection, refund replay, cancellation and Kafka delivery. Chrome exercises a mobile signup and checkout. The short load check issues 200 availability queries across 20 clients. These are local regression checks.

## Before public deployment

- Confirm pricing, location, rental terms, insurance, original-document procedures, cancellation and refund rules. Replace illustrative vehicle photos. Add retention and deletion workflows for identity records and restrict and audit document access.
- Use managed secrets and key rotation, HTTPS, isolated service credentials, authenticated internal traffic, admin MFA, verified contacts, session revocation, abuse protection and a security review. Replace the static single-host gateway setup with a load balancer and validated proxy IP handling before scaling.
- Configure backups and restore drills, durable replicated infrastructure, indexed pagination, monitoring and alerting. Compose runs one PostgreSQL instance, Redis instance and Kafka broker. Benchmark realistic mixed traffic and failure recovery against a defined latency and availability target.
- Run provider sandbox payments, delayed capture, payment failure, webhook redelivery, refund reconciliation, email and SMS delivery tests. Validate settlement and operational support before switching to live keys.
