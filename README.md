# Carrier Sales Backend

External backend for HappyRobot's inbound carrier sales automation. Provides HTTP/JSON endpoints for carrier verification, OTP, load search/booking, and rate negotiation.

## Setup

```bash
npm install
cp .env.example .env
# Edit .env with your real credentials
```

## Run

```bash
npm run dev          # Development with hot reload
npm run build        # Compile TypeScript
npm start            # Run compiled JS
```

## Docker

```bash
docker build -t carrier-sales-backend .
docker run --env-file .env -p 8080:8080 carrier-sales-backend
```

Or with docker-compose:

```bash
docker compose up --build
```

## Test

```bash
npm test
```

## API Endpoints

All endpoints except `/health` require `Authorization: Bearer <BACKEND_API_KEY>`.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Health check |
| POST | `/tms/debug` | TMS connectivity test |
| POST | `/carrier/verify` | FMCSA authority lookup |
| POST | `/carrier/send-otp` | Send OTP (mock) |
| POST | `/carrier/verify-otp` | Verify OTP code |
| POST | `/loads/search` | Search available loads |
| POST | `/loads/get` | Get load details |
| POST | `/loads/book` | Book a load |
| POST | `/negotiation/evaluate` | Evaluate rate negotiation |
| POST | `/call-events` | Log call event |

## Environment Variables

See `.env.example` for all required configuration.

## Architecture

- **Fastify** HTTP server with Zod validation
- **TMS TCP Client** connects to legacy TMS over raw TCP sockets
- **FMCSA Service** verifies carrier authority via the FMCSA API
- **OTP Service** mock implementation (no real SMS)
- **Negotiation Engine** enforces `max_rate` ceiling without exposing it

## Known Limitations

- **FMCSA phone numbers** — The FMCSA SAFER API verifies carrier authority status (active/inactive) but does not return phone numbers. In production, the carrier's registered phone would come from the brokerage's internal carrier database. For this POC, a mock phone number (`+15555550123`) is returned for verified carriers so the OTP flow can be demonstrated end-to-end.
- **OTP is mocked** — No real SMS is sent. Codes are generated and stored in-memory. In dev mode, codes are logged to the console for testing. In production, this would be replaced with a real SMS provider (Twilio, etc.).
- **OTP codes are in-memory** — Stored in a Map and lost on server restart. A production system would use a persistent store (Redis, database).
- **FMCSA response parsing** — Assumes the SAFER Web API response shape (`content.carrier.allowedToOperate`).
