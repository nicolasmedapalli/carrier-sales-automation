# Carrier Sales Backend — Design Spec

## Overview

External backend for HappyRobot's inbound carrier sales automation. Exposes HTTP/JSON endpoints that HappyRobot's voice workflow calls to verify carriers, manage OTP, search/book loads from a legacy TMS, and evaluate rate negotiations.

**Stack**: TypeScript, Fastify, Zod, Vitest, Docker

**Architecture**: Stateless backend. No database. OTP codes stored in-memory with TTL expiry. Fresh TCP connection per TMS request. Negotiation evaluation is stateless — caller passes round context.

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | /health | Health check, no auth |
| POST | /tms/debug | TMS connectivity test via DEBUG_ECHO |
| POST | /carrier/verify | FMCSA authority lookup by MC number |
| POST | /carrier/send-otp | Generate and "send" OTP (mock — no real SMS) |
| POST | /carrier/verify-otp | Verify OTP code against session |
| POST | /loads/search | Query TMS for matching loads |
| POST | /loads/get | Get single load detail from TMS |
| POST | /loads/book | Book/reserve a load via TMS |
| POST | /negotiation/evaluate | Evaluate carrier offer against hidden max_rate |
| POST | /call-events | Log structured call event |

All endpoints except /health require `Authorization: Bearer <BACKEND_API_KEY>`.

## TMS TCP Client

Each TMS interaction:
1. Open fresh TCP socket to TMS_HOST:TMS_PORT
2. Build pipe-delimited request: `CMD:<cmd>|AUTH:<token>|<fields>\r\n`
3. Send and read until `END\r\n`, `ERR` line, socket close, or timeout (TMS_TIMEOUT_MS)
4. Parse response — split pipe-delimited KEY:VALUE pairs, trim space-padding
5. Close socket

Commands: `DEBUG_ECHO`, `LOAD_QUERY`, `LOAD_GET`, `LOAD_BOOK`

Retry policy:
- LOAD_QUERY, LOAD_GET: retry up to TMS_MAX_RETRIES on timeout/error
- LOAD_BOOK: no automatic retry (risk of duplicate booking)
- DEBUG_ECHO: no retry

Error mapping: TMS error codes (AUTH_FAILED, UNKNOWN_LOAD, ALREADY_BOOKED, etc.) map to safe backend reason strings. Malformed responses and timeouts produce `tms_malformed_request_or_response` or `tms_timeout`.

Sanitization: strip `|`, `\r`, `\n` from TMS field values before returning.

## FMCSA Service

Real API integration using FMCSA_API_KEY and FMCSA_BASE_URL from environment.

Flow:
1. Normalize MC number (strip spaces, dashes, leading "MC" prefix)
2. Call FMCSA API
3. Extract legal name, authority status, phone number
4. Return verified=true if authority ACTIVE, verified=false with reason otherwise

Failure modes: carrier not found, inactive authority, FMCSA API unavailable.

## OTP Service (Mock)

In-memory Map keyed by session ID (UUID). Each entry stores: code (6-digit), phone, mcNumber, expiresAt.

- send-otp: generates code, stores in map, returns session ID and TTL. Code logged in dev mode only.
- verify-otp: checks code against session, checks expiry. Returns valid true/false.

No real SMS is sent. Interface designed for drop-in replacement with Twilio or similar.

Phone number must match FMCSA-provided number — no caller-provided alternate.

## Negotiation Engine

Stateless evaluation. On each call to /negotiation/evaluate:
1. Fetch load from TMS via LOAD_GET to get max_rate
2. Compare carrier_offer against max_rate:
   - carrier_offer <= max_rate → accept
   - carrier_offer > max_rate, round >= 3 → reject
   - carrier_offer > max_rate, round < 3 → counter

Counter-offer strategy:
- Round 1: loadboard_rate + (max_rate - loadboard_rate) * 0.4
- Round 2: loadboard_rate + (max_rate - loadboard_rate) * 0.7

Agent messages use natural language. Never contain "my max is", "ceiling", "I can go up to". Only "I can offer", "I can make that work at", etc.

max_rate is NEVER included in any API response. Used only inside negotiation service.

## Load Responses

Load search and get responses include all TMS fields EXCEPT max_rate:
load_id, origin, destination, pickup_datetime, delivery_datetime, equipment_type, loadboard_rate, weight, commodity_type, num_of_pieces, miles, dimensions, notes.

## Call Events

Simple logging endpoint. Receives structured event data, logs via pino, returns { logged: true }. Supplemental to HappyRobot Twin (primary call activity log).

## Infrastructure

- Dockerfile: multi-stage build with node:20-alpine
- docker-compose.yml: single service, reads .env, exposes PORT
- .env.example: all config vars with placeholder values
- pino for structured JSON logging
- No sensitive data (max_rate, API keys, tokens) in logs

## Request Validation

All request bodies validated with Zod schemas. Invalid requests return 400 with structured error. Global error handler catches unhandled errors — never leaks stack traces.

## Test Coverage (Minimal)

- TMS parser: pipe-delimited parsing, space-trimming, error code extraction, malformed input handling
- Negotiation: accept/counter/reject logic, boundary cases (offer exactly at max_rate, offer below loadboard_rate), round enforcement, message safety

## File Structure

```
src/
  server.ts          — Fastify app setup, route registration
  config.ts          — Environment variable loading with defaults
  routes/
    health.routes.ts
    tms.routes.ts
    carrier.routes.ts
    loads.routes.ts
    negotiation.routes.ts
    call-events.routes.ts
  services/
    fmcsa.service.ts
    otp.service.ts
    negotiation.service.ts
  tms/
    tmsClient.ts     — TCP connection, send, receive
    tmsParser.ts     — Response parsing, field extraction
    tmsCommands.ts   — Typed command functions (queryLoads, getLoad, bookLoad, debugEcho)
    tmsTypes.ts      — TypeScript types for TMS records
  middleware/
    auth.middleware.ts
    error.middleware.ts
  schemas/
    carrier.schemas.ts
    loads.schemas.ts
    negotiation.schemas.ts
  utils/
    logger.ts
tests/
  tmsParser.test.ts
  negotiation.test.ts
```
