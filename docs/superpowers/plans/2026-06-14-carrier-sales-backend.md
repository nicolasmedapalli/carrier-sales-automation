# Carrier Sales Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the external HTTP/JSON backend that HappyRobot's voice workflow calls to verify carriers, manage OTP, query/book loads from a legacy TMS, and evaluate rate negotiations.

**Architecture:** Stateless Fastify server. OTP codes in an in-memory Map with TTL. Fresh TCP connection per TMS request. Negotiation evaluation is stateless — caller passes round context. No database.

**Tech Stack:** TypeScript, Fastify, Zod, Vitest, pino, Docker, Node.js 20

---

### Task 1: Project Scaffold & Config

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.env.example`
- Create: `.gitignore`
- Create: `vitest.config.ts`
- Create: `src/config.ts`
- Create: `src/utils/logger.ts`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "carrier-sales-backend",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc",
    "start": "node dist/server.js",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "dotenv": "^16.4.5",
    "fastify": "^5.2.1",
    "pino": "^9.6.0",
    "zod": "^3.24.2"
  },
  "devDependencies": {
    "@types/node": "^22.10.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vitest": "^3.1.0"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 3: Create .env.example**

```bash
PORT=8080

# Auth used by HappyRobot when calling this backend
BACKEND_API_KEY=replace_me

# Legacy TMS
TMS_HOST=tramway.proxy.rlwy.net
TMS_PORT=17159
TMS_AUTH_TOKEN=replace_me

# FMCSA
FMCSA_API_KEY=replace_me
FMCSA_BASE_URL=https://mobile.fmcsa.dot.gov/qc/services/carriers

# OTP
OTP_TTL_SECONDS=300

# Runtime
NODE_ENV=development
LOG_LEVEL=info
TMS_TIMEOUT_MS=8000
TMS_MAX_RETRIES=2
```

- [ ] **Step 4: Create .gitignore**

```
node_modules/
dist/
.env
*.log
```

- [ ] **Step 5: Create vitest.config.ts**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
  },
});
```

- [ ] **Step 6: Create src/config.ts**

```typescript
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

const envSchema = z.object({
  PORT: z.coerce.number().default(8080),
  BACKEND_API_KEY: z.string().min(1),
  TMS_HOST: z.string().min(1),
  TMS_PORT: z.coerce.number(),
  TMS_AUTH_TOKEN: z.string().min(1),
  TMS_TIMEOUT_MS: z.coerce.number().default(8000),
  TMS_MAX_RETRIES: z.coerce.number().default(2),
  FMCSA_API_KEY: z.string().min(1),
  FMCSA_BASE_URL: z.string().min(1),
  OTP_TTL_SECONDS: z.coerce.number().default(300),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export const config = envSchema.parse(process.env);
export type Config = z.infer<typeof envSchema>;
```

- [ ] **Step 7: Create src/utils/logger.ts**

```typescript
import pino from 'pino';
import { config } from '../config.js';

export const logger = pino({
  level: config.LOG_LEVEL,
  transport: config.NODE_ENV === 'development'
    ? { target: 'pino/file', options: { destination: 1 } }
    : undefined,
});
```

- [ ] **Step 8: Install dependencies and verify**

Run: `npm install`
Expected: `node_modules/` created, no errors.

Run: `npx tsc --noEmit`
Expected: No type errors (may warn about empty project — that's fine).

- [ ] **Step 9: Commit**

```bash
git add package.json tsconfig.json .env.example .gitignore vitest.config.ts src/config.ts src/utils/logger.ts package-lock.json
git commit -m "feat: project scaffold with config, logger, and dev tooling"
```

---

### Task 2: TMS Types & Parser (TDD)

**Files:**
- Create: `src/tms/tmsTypes.ts`
- Create: `tests/tmsParser.test.ts`
- Create: `src/tms/tmsParser.ts`

- [ ] **Step 1: Create src/tms/tmsTypes.ts**

```typescript
export interface TmsLoadRecord {
  load_id: string;
  origin: string;
  destination: string;
  pickup_datetime: string;
  delivery_datetime: string;
  equipment_type: string;
  loadboard_rate: number;
  max_rate: number;
  weight: number;
  commodity_type: string;
  num_of_pieces: number;
  miles: number;
  dimensions: string;
  notes: string;
}

export interface TmsBookingRecord {
  booking_reference: string;
  load_id: string;
  status: string;
}

export interface TmsSuccessResponse {
  ok: true;
  records: Record<string, string>[];
}

export interface TmsErrorResponse {
  ok: false;
  code: string;
  message: string;
}

export type TmsResponse = TmsSuccessResponse | TmsErrorResponse;

export const TMS_ERROR_MAP: Record<string, string> = {
  AUTH_FAILED: 'tms_auth_failed',
  UNKNOWN_CMD: 'tms_unknown_command',
  MISSING_FIELD: 'tms_missing_field',
  UNKNOWN_LOAD: 'unknown_load',
  ALREADY_BOOKED: 'already_booked',
  INVALID_RATE: 'invalid_rate',
  MALFORMED: 'tms_malformed_request_or_response',
  SERVER_ERROR: 'tms_server_error',
  TIMEOUT: 'tms_timeout',
  CONNECTION_ERROR: 'tms_connection_error',
};

export function mapTmsError(code: string): string {
  return TMS_ERROR_MAP[code] || 'tms_unknown_error';
}
```

- [ ] **Step 2: Write failing parser tests**

Create `tests/tmsParser.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { parseResponse, parseFields, sanitize, buildRequest } from '../src/tms/tmsParser.js';

describe('sanitize', () => {
  it('strips pipe characters', () => {
    expect(sanitize('hello|world')).toBe('helloworld');
  });

  it('strips carriage return and newline', () => {
    expect(sanitize('hello\r\nworld')).toBe('helloworld');
  });

  it('leaves clean strings unchanged', () => {
    expect(sanitize('Chicago, IL')).toBe('Chicago, IL');
  });
});

describe('parseFields', () => {
  it('parses pipe-delimited KEY:VALUE pairs', () => {
    const result = parseFields('LOAD_ID:LD123|ORIGIN:Chicago, IL|WEIGHT:42000');
    expect(result).toEqual({
      LOAD_ID: 'LD123',
      ORIGIN: 'Chicago, IL',
      WEIGHT: '42000',
    });
  });

  it('trims right-side spaces from values', () => {
    const result = parseFields('LOAD_ID:LD123   |ORIGIN:Chicago     ');
    expect(result['LOAD_ID']).toBe('LD123');
    expect(result['ORIGIN']).toBe('Chicago');
  });

  it('handles values containing colons', () => {
    const result = parseFields('NOTES:Pickup at 09:00 AM');
    expect(result['NOTES']).toBe('Pickup at 09:00 AM');
  });

  it('skips segments without a colon', () => {
    const result = parseFields('LOAD_ID:LD123|garbage|ORIGIN:Dallas');
    expect(result).toEqual({ LOAD_ID: 'LD123', ORIGIN: 'Dallas' });
  });
});

describe('parseResponse', () => {
  it('parses a single-record success response', () => {
    const raw = 'LOAD_ID:LD123|ORIGIN:Chicago, IL|MILES:925\r\nEND\r\n';
    const result = parseResponse(raw);
    expect(result).toEqual({
      ok: true,
      records: [{ LOAD_ID: 'LD123', ORIGIN: 'Chicago, IL', MILES: '925' }],
    });
  });

  it('parses a multi-record success response', () => {
    const raw = 'LOAD_ID:LD1|ORIGIN:A\r\nLOAD_ID:LD2|ORIGIN:B\r\nEND\r\n';
    const result = parseResponse(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records).toHaveLength(2);
      expect(result.records[0]['LOAD_ID']).toBe('LD1');
      expect(result.records[1]['LOAD_ID']).toBe('LD2');
    }
  });

  it('parses an empty success response (no records)', () => {
    const raw = 'END\r\n';
    const result = parseResponse(raw);
    expect(result).toEqual({ ok: true, records: [] });
  });

  it('parses an error response', () => {
    const raw = 'ERR:UNKNOWN_LOAD|MSG:Load not found\r\n';
    const result = parseResponse(raw);
    expect(result).toEqual({
      ok: false,
      code: 'UNKNOWN_LOAD',
      message: 'Load not found',
    });
  });

  it('handles error response with no MSG field', () => {
    const raw = 'ERR:SERVER_ERROR\r\n';
    const result = parseResponse(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('SERVER_ERROR');
    }
  });

  it('returns malformed for empty input', () => {
    const result = parseResponse('');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('MALFORMED');
    }
  });

  it('sanitizes field values in records', () => {
    const raw = 'NOTES:has|pipe\r\nEND\r\n';
    const result = parseResponse(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records[0]['NOTES']).toBe('haspipe');
    }
  });
});

describe('buildRequest', () => {
  it('builds a pipe-delimited request with CMD and AUTH first', () => {
    const result = buildRequest('LOAD_QUERY', 'mytoken', { ORIGIN: 'Chicago', EQUIP: 'dry van' });
    expect(result).toBe('CMD:LOAD_QUERY|AUTH:mytoken|ORIGIN:Chicago|EQUIP:dry van\r\n');
  });

  it('builds a request with no extra fields', () => {
    const result = buildRequest('DEBUG_ECHO', 'mytoken', {});
    expect(result).toBe('CMD:DEBUG_ECHO|AUTH:mytoken\r\n');
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/tmsParser.test.ts`
Expected: FAIL — cannot find module `../src/tms/tmsParser.js`

- [ ] **Step 4: Implement the parser**

Create `src/tms/tmsParser.ts`:

```typescript
import type { TmsResponse } from './tmsTypes.js';

export function sanitize(value: string): string {
  return value.replace(/[|\r\n]/g, '');
}

export function parseFields(line: string): Record<string, string> {
  const result: Record<string, string> = {};
  const parts = line.split('|');
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.substring(0, colonIdx).trim();
    const value = sanitize(part.substring(colonIdx + 1).trimEnd());
    result[key] = value;
  }
  return result;
}

export function parseResponse(raw: string): TmsResponse {
  const lines = raw.split('\r\n').filter(l => l.length > 0);

  if (lines.length === 0) {
    return { ok: false, code: 'MALFORMED', message: 'Empty response' };
  }

  if (lines[0].startsWith('ERR')) {
    const fields = parseFields(lines[0]);
    return {
      ok: false,
      code: fields['ERR'] || 'UNKNOWN',
      message: fields['MSG'] || 'Unknown error',
    };
  }

  const records: Record<string, string>[] = [];
  for (const line of lines) {
    if (line === 'END') break;
    records.push(parseFields(line));
  }

  return { ok: true, records };
}

export function buildRequest(
  command: string,
  authToken: string,
  fields: Record<string, string>,
): string {
  const parts = [`CMD:${command}`, `AUTH:${authToken}`];
  for (const [key, value] of Object.entries(fields)) {
    parts.push(`${key}:${value}`);
  }
  return parts.join('|') + '\r\n';
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/tmsParser.test.ts`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/tms/tmsTypes.ts src/tms/tmsParser.ts tests/tmsParser.test.ts
git commit -m "feat: TMS types and response parser with tests"
```

---

### Task 3: TMS Client & Commands

**Files:**
- Create: `src/tms/tmsClient.ts`
- Create: `src/tms/tmsCommands.ts`

- [ ] **Step 1: Create src/tms/tmsClient.ts**

```typescript
import * as net from 'node:net';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { buildRequest, parseResponse } from './tmsParser.js';
import type { TmsResponse } from './tmsTypes.js';

export function sendTmsRequest(
  command: string,
  fields: Record<string, string> = {},
): Promise<TmsResponse> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let data = '';
    let resolved = false;

    const finish = (response: TmsResponse) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve(response);
    };

    socket.setTimeout(config.TMS_TIMEOUT_MS);

    socket.connect(config.TMS_PORT, config.TMS_HOST, () => {
      const request = buildRequest(command, config.TMS_AUTH_TOKEN, fields);
      logger.debug({ command, fields }, 'TMS request sent');
      socket.write(request, 'ascii');
    });

    socket.on('data', (chunk) => {
      data += chunk.toString('ascii');
      if (data.includes('END\r\n') || /^ERR/m.test(data)) {
        logger.debug({ command, rawLength: data.length }, 'TMS response received');
        finish(parseResponse(data));
      }
    });

    socket.on('timeout', () => {
      logger.warn({ command }, 'TMS request timed out');
      finish({ ok: false, code: 'TIMEOUT', message: 'TMS request timed out' });
    });

    socket.on('error', (err) => {
      logger.error({ command, error: err.message }, 'TMS connection error');
      finish({ ok: false, code: 'CONNECTION_ERROR', message: err.message });
    });

    socket.on('close', () => {
      if (!resolved && data) {
        finish(parseResponse(data));
      } else if (!resolved) {
        finish({ ok: false, code: 'CONNECTION_CLOSED', message: 'Connection closed without response' });
      }
    });
  });
}
```

- [ ] **Step 2: Create src/tms/tmsCommands.ts**

```typescript
import { config } from '../config.js';
import { sendTmsRequest } from './tmsClient.js';
import type { TmsResponse, TmsLoadRecord, TmsBookingRecord } from './tmsTypes.js';
import { mapTmsError } from './tmsTypes.js';

function isRetryable(code: string): boolean {
  return ['TIMEOUT', 'CONNECTION_ERROR', 'SERVER_ERROR', 'CONNECTION_CLOSED'].includes(code);
}

function recordToLoad(record: Record<string, string>): TmsLoadRecord {
  return {
    load_id: record['LOAD_ID'] || '',
    origin: record['ORIGIN'] || '',
    destination: record['DESTINATION'] || '',
    pickup_datetime: record['PICKUP_DATETIME'] || '',
    delivery_datetime: record['DELIVERY_DATETIME'] || '',
    equipment_type: record['EQUIPMENT_TYPE'] || '',
    loadboard_rate: parseFloat(record['LOADBOARD_RATE'] || '0'),
    max_rate: parseFloat(record['MAX_RATE'] || '0'),
    weight: parseFloat(record['WEIGHT'] || '0'),
    commodity_type: record['COMMODITY_TYPE'] || '',
    num_of_pieces: parseInt(record['NUM_OF_PIECES'] || '0', 10),
    miles: parseFloat(record['MILES'] || '0'),
    dimensions: record['DIMENSIONS'] || '',
    notes: record['NOTES'] || '',
  };
}

function recordToBooking(record: Record<string, string>): TmsBookingRecord {
  return {
    booking_reference: record['BOOKING_REF'] || '',
    load_id: record['LOAD_ID'] || '',
    status: record['STATUS'] || '',
  };
}

async function withRetry(
  fn: () => Promise<TmsResponse>,
  maxRetries: number,
): Promise<TmsResponse> {
  let lastResponse: TmsResponse = { ok: false, code: 'UNKNOWN', message: 'No attempts made' };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    lastResponse = await fn();
    if (lastResponse.ok) return lastResponse;
    if (!isRetryable(lastResponse.code)) return lastResponse;
  }
  return lastResponse;
}

export async function debugEcho(message: string): Promise<TmsResponse> {
  return sendTmsRequest('DEBUG_ECHO', { MSG: message });
}

export async function queryLoads(
  origin: string,
  destination: string,
  equipmentType: string,
  pickupDate?: string,
): Promise<{ ok: true; loads: TmsLoadRecord[] } | { ok: false; reason: string; message: string }> {
  const fields: Record<string, string> = {
    ORIGIN: origin,
    DESTINATION: destination,
    EQUIPMENT_TYPE: equipmentType,
  };
  if (pickupDate) fields['PICKUP_DATE'] = pickupDate;

  const response = await withRetry(
    () => sendTmsRequest('LOAD_QUERY', fields),
    config.TMS_MAX_RETRIES,
  );

  if (response.ok) {
    return { ok: true, loads: response.records.map(recordToLoad) };
  }
  return { ok: false, reason: mapTmsError(response.code), message: response.message };
}

export async function getLoad(
  loadId: string,
): Promise<{ ok: true; load: TmsLoadRecord } | { ok: false; reason: string; message: string }> {
  const response = await withRetry(
    () => sendTmsRequest('LOAD_GET', { LOAD_ID: loadId }),
    config.TMS_MAX_RETRIES,
  );

  if (response.ok) {
    if (response.records.length === 0) {
      return { ok: false, reason: 'unknown_load', message: 'Load not found' };
    }
    return { ok: true, load: recordToLoad(response.records[0]) };
  }
  return { ok: false, reason: mapTmsError(response.code), message: response.message };
}

export async function bookLoad(
  loadId: string,
  mcNumber: string,
  rate: number,
): Promise<{ ok: true; booking: TmsBookingRecord } | { ok: false; reason: string; message: string }> {
  const response = await sendTmsRequest('LOAD_BOOK', {
    LOAD_ID: loadId,
    MC_NUMBER: mcNumber,
    RATE: String(rate),
  });

  if (response.ok) {
    if (response.records.length === 0) {
      return { ok: false, reason: 'booking_status_unknown', message: 'No booking confirmation received' };
    }
    return { ok: true, booking: recordToBooking(response.records[0]) };
  }
  return { ok: false, reason: mapTmsError(response.code), message: response.message };
}
```

- [ ] **Step 3: Verify types compile**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 4: Commit**

```bash
git add src/tms/tmsClient.ts src/tms/tmsCommands.ts
git commit -m "feat: TMS TCP client with retry logic and typed commands"
```

---

### Task 4: Middleware, Schemas & Server Shell

**Files:**
- Create: `src/middleware/auth.middleware.ts`
- Create: `src/middleware/error.middleware.ts`
- Create: `src/schemas/carrier.schemas.ts`
- Create: `src/schemas/loads.schemas.ts`
- Create: `src/schemas/negotiation.schemas.ts`
- Create: `src/routes/health.routes.ts`
- Create: `src/server.ts`

- [ ] **Step 1: Create src/middleware/auth.middleware.ts**

```typescript
import type { FastifyRequest, FastifyReply, HookHandlerDoneFunction } from 'fastify';
import { config } from '../config.js';

export function authMiddleware(
  request: FastifyRequest,
  reply: FastifyReply,
  done: HookHandlerDoneFunction,
): void {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    reply.status(401).send({ error: 'missing_api_key' });
    return;
  }

  const token = header.slice(7);
  if (token !== config.BACKEND_API_KEY) {
    reply.status(401).send({ error: 'invalid_api_key' });
    return;
  }

  done();
}
```

- [ ] **Step 2: Create src/middleware/error.middleware.ts**

```typescript
import type { FastifyError, FastifyRequest, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof ZodError) {
    reply.status(400).send({
      error: 'validation_error',
      details: error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }

  request.log.error(error);
  const statusCode = error.statusCode || 500;
  reply.status(statusCode).send({
    error: statusCode >= 500 ? 'internal_error' : error.message,
  });
}
```

- [ ] **Step 3: Create src/schemas/carrier.schemas.ts**

```typescript
import { z } from 'zod';

export const verifyCarrierSchema = z.object({
  mc_number: z.string().min(1),
});

export const sendOtpSchema = z.object({
  mc_number: z.string().min(1),
  phone: z.string().min(1),
});

export const verifyOtpSchema = z.object({
  otp_session_id: z.string().min(1),
  code: z.string().min(1),
});
```

- [ ] **Step 4: Create src/schemas/loads.schemas.ts**

```typescript
import { z } from 'zod';

export const searchLoadsSchema = z.object({
  mc_number: z.string().min(1),
  origin: z.string().min(1),
  destination: z.string().min(1),
  equipment_type: z.string().min(1),
  pickup_date: z.string().optional(),
});

export const getLoadSchema = z.object({
  load_id: z.string().min(1),
});

export const bookLoadSchema = z.object({
  load_id: z.string().min(1),
  mc_number: z.string().min(1),
  agreed_rate: z.number().positive(),
});
```

- [ ] **Step 5: Create src/schemas/negotiation.schemas.ts**

```typescript
import { z } from 'zod';

export const evaluateNegotiationSchema = z.object({
  load_id: z.string().min(1),
  round: z.number().int().min(1).max(3),
  carrier_offer: z.number().positive(),
  last_broker_offer: z.number().positive(),
});
```

- [ ] **Step 6: Create src/routes/health.routes.ts**

```typescript
import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => {
    return {
      ok: true,
      service: 'carrier-sales-backend',
      timestamp: new Date().toISOString(),
    };
  });
}
```

- [ ] **Step 7: Create src/server.ts**

```typescript
import Fastify from 'fastify';
import { config } from './config.js';
import { logger } from './utils/logger.js';
import { errorHandler } from './middleware/error.middleware.js';
import { authMiddleware } from './middleware/auth.middleware.js';
import { healthRoutes } from './routes/health.routes.js';

export function buildApp() {
  const app = Fastify({ logger: logger });
  app.setErrorHandler(errorHandler);
  app.register(healthRoutes);
  return app;
}

async function start() {
  const app = buildApp();
  try {
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
```

Note: `authMiddleware` is imported but not yet registered globally — it will be added per-route-group in later tasks so `/health` stays unauthenticated.

- [ ] **Step 8: Verify server starts**

Create a `.env` file by copying `.env.example` and filling in placeholder values (any strings — we just need it to parse):

```bash
cp .env.example .env
```

Edit `.env` to set `BACKEND_API_KEY=test123` and other required fields to dummy values.

Run: `npx tsx src/server.ts &` (background, then kill after test)
Run: `curl http://localhost:8080/health`
Expected: `{"ok":true,"service":"carrier-sales-backend","timestamp":"..."}`
Kill the background server.

- [ ] **Step 9: Verify types compile**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 10: Commit**

```bash
git add src/middleware/ src/schemas/ src/routes/health.routes.ts src/server.ts
git commit -m "feat: server shell with auth middleware, schemas, health route"
```

---

### Task 5: TMS Debug & Load Routes

**Files:**
- Create: `src/routes/tms.routes.ts`
- Create: `src/routes/loads.routes.ts`

- [ ] **Step 1: Create src/routes/tms.routes.ts**

```typescript
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { debugEcho } from '../tms/tmsCommands.js';

const debugSchema = z.object({
  message: z.string().min(1),
});

export async function tmsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/tms/debug', async (request, reply) => {
    const body = debugSchema.parse(request.body);
    const result = await debugEcho(body.message);

    if (!result.ok) {
      return reply.status(502).send({
        ok: false,
        error: result.code,
        message: result.message,
      });
    }

    return { ok: true, echo: { raw: JSON.stringify(result.records), parsed: result.records[0] || {} } };
  });
}
```

- [ ] **Step 2: Create src/routes/loads.routes.ts**

```typescript
import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { searchLoadsSchema, getLoadSchema, bookLoadSchema } from '../schemas/loads.schemas.js';
import { queryLoads, getLoad, bookLoad } from '../tms/tmsCommands.js';
import type { TmsLoadRecord } from '../tms/tmsTypes.js';

function stripMaxRate(load: TmsLoadRecord): Omit<TmsLoadRecord, 'max_rate'> {
  const { max_rate, ...safe } = load;
  return safe;
}

export async function loadsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/loads/search', async (request, reply) => {
    const body = searchLoadsSchema.parse(request.body);
    const result = await queryLoads(body.origin, body.destination, body.equipment_type, body.pickup_date);

    if (!result.ok) {
      return reply.status(502).send({ error: result.reason, message: result.message });
    }

    return { loads: result.loads.map(stripMaxRate) };
  });

  app.post('/loads/get', async (request, reply) => {
    const body = getLoadSchema.parse(request.body);
    const result = await getLoad(body.load_id);

    if (!result.ok) {
      return reply.status(result.reason === 'unknown_load' ? 404 : 502).send({
        error: result.reason,
        message: result.message,
      });
    }

    return { load: stripMaxRate(result.load) };
  });

  app.post('/loads/book', async (request, reply) => {
    const body = bookLoadSchema.parse(request.body);
    const result = await bookLoad(body.load_id, body.mc_number, body.agreed_rate);

    if (!result.ok) {
      const status = result.reason === 'already_booked' ? 409 : 502;
      return reply.status(status).send({
        booked: false,
        reason: result.reason,
      });
    }

    return {
      booked: true,
      load_id: result.booking.load_id,
      booking_reference: result.booking.booking_reference,
      agreed_rate: body.agreed_rate,
      status: result.booking.status || 'tentatively_reserved',
    };
  });
}
```

- [ ] **Step 3: Register routes in server.ts**

Update `src/server.ts` — add imports and register:

```typescript
import { tmsRoutes } from './routes/tms.routes.js';
import { loadsRoutes } from './routes/loads.routes.js';
```

Inside `buildApp()`, after `app.register(healthRoutes)`:

```typescript
app.register(tmsRoutes);
app.register(loadsRoutes);
```

- [ ] **Step 4: Verify types compile**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 5: Commit**

```bash
git add src/routes/tms.routes.ts src/routes/loads.routes.ts src/server.ts
git commit -m "feat: TMS debug and load search/get/book routes"
```

---

### Task 6: FMCSA Service & Carrier Verify Route

**Files:**
- Create: `src/services/fmcsa.service.ts`
- Create: `src/routes/carrier.routes.ts`

- [ ] **Step 1: Create src/services/fmcsa.service.ts**

```typescript
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

export interface FmcsaResult {
  verified: boolean;
  mc_number: string;
  legal_name?: string;
  authority_status?: string;
  registered_phone?: string;
  reason?: string;
  source: string;
}

function normalizeMcNumber(mc: string): string {
  return mc.replace(/^MC[-\s]*/i, '').replace(/[\s-]/g, '');
}

export async function verifyCarrier(mcNumber: string): Promise<FmcsaResult> {
  const normalized = normalizeMcNumber(mcNumber);
  const url = `${config.FMCSA_BASE_URL}/${normalized}?webKey=${config.FMCSA_API_KEY}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      logger.warn({ mc: normalized, status: response.status }, 'FMCSA API error');
      return {
        verified: false,
        mc_number: normalized,
        reason: response.status === 404 ? 'carrier_not_found' : 'fmcsa_unavailable',
        source: 'FMCSA',
      };
    }

    const data = await response.json() as any;
    const carrier = data?.content?.carrier;

    if (!carrier) {
      return {
        verified: false,
        mc_number: normalized,
        reason: 'carrier_not_found',
        source: 'FMCSA',
      };
    }

    const isActive = carrier.allowedToOperate === 'Y';
    const phone = carrier.phNumber
      ? `+1${String(carrier.phNumber).replace(/\D/g, '')}`
      : undefined;

    if (!isActive) {
      return {
        verified: false,
        mc_number: normalized,
        legal_name: carrier.legalName,
        authority_status: 'INACTIVE',
        reason: 'inactive_authority',
        source: 'FMCSA',
      };
    }

    return {
      verified: true,
      mc_number: normalized,
      legal_name: carrier.legalName,
      authority_status: 'ACTIVE',
      registered_phone: phone,
      source: 'FMCSA',
    };
  } catch (err: any) {
    logger.error({ mc: normalized, error: err.message }, 'FMCSA request failed');
    return {
      verified: false,
      mc_number: normalized,
      reason: 'fmcsa_unavailable',
      source: 'FMCSA',
    };
  }
}
```

- [ ] **Step 2: Create src/routes/carrier.routes.ts (verify only for now)**

```typescript
import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { verifyCarrierSchema } from '../schemas/carrier.schemas.js';
import { verifyCarrier } from '../services/fmcsa.service.js';

export async function carrierRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/carrier/verify', async (request) => {
    const body = verifyCarrierSchema.parse(request.body);
    return verifyCarrier(body.mc_number);
  });
}
```

- [ ] **Step 3: Register in server.ts**

Add import:

```typescript
import { carrierRoutes } from './routes/carrier.routes.js';
```

Inside `buildApp()`:

```typescript
app.register(carrierRoutes);
```

- [ ] **Step 4: Verify types compile**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 5: Commit**

```bash
git add src/services/fmcsa.service.ts src/routes/carrier.routes.ts src/server.ts
git commit -m "feat: FMCSA carrier verification service and route"
```

---

### Task 7: OTP Service & Carrier OTP Routes

**Files:**
- Create: `src/services/otp.service.ts`
- Modify: `src/routes/carrier.routes.ts`

- [ ] **Step 1: Create src/services/otp.service.ts**

```typescript
import { randomUUID, randomInt } from 'node:crypto';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

interface OtpEntry {
  code: string;
  phone: string;
  mcNumber: string;
  expiresAt: number;
}

const store = new Map<string, OtpEntry>();

export function sendOtp(
  mcNumber: string,
  phone: string,
): { sent: true; otp_session_id: string; expires_in_seconds: number } | { sent: false; reason: string } {
  const sessionId = randomUUID();
  const code = String(randomInt(100000, 999999));
  const expiresAt = Date.now() + config.OTP_TTL_SECONDS * 1000;

  store.set(sessionId, { code, phone, mcNumber, expiresAt });

  if (config.NODE_ENV === 'development') {
    logger.info({ sessionId, code, phone }, 'OTP generated (mock — no SMS sent)');
  }

  return {
    sent: true,
    otp_session_id: sessionId,
    expires_in_seconds: config.OTP_TTL_SECONDS,
  };
}

export function verifyOtp(
  sessionId: string,
  code: string,
): { valid: true } | { valid: false; reason: string } {
  const entry = store.get(sessionId);

  if (!entry) {
    return { valid: false, reason: 'invalid_session' };
  }

  if (Date.now() > entry.expiresAt) {
    store.delete(sessionId);
    return { valid: false, reason: 'expired' };
  }

  if (entry.code !== code) {
    return { valid: false, reason: 'invalid_code' };
  }

  store.delete(sessionId);
  return { valid: true };
}
```

- [ ] **Step 2: Add OTP routes to carrier.routes.ts**

Add imports at top of `src/routes/carrier.routes.ts`:

```typescript
import { sendOtpSchema, verifyOtpSchema } from '../schemas/carrier.schemas.js';
import { sendOtp, verifyOtp } from '../services/otp.service.js';
```

Add these routes inside the `carrierRoutes` function, after the `/carrier/verify` route:

```typescript
  app.post('/carrier/send-otp', async (request) => {
    const body = sendOtpSchema.parse(request.body);
    return sendOtp(body.mc_number, body.phone);
  });

  app.post('/carrier/verify-otp', async (request) => {
    const body = verifyOtpSchema.parse(request.body);
    return verifyOtp(body.otp_session_id, body.code);
  });
```

- [ ] **Step 3: Verify types compile**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 4: Commit**

```bash
git add src/services/otp.service.ts src/routes/carrier.routes.ts
git commit -m "feat: mock OTP service with send and verify endpoints"
```

---

### Task 8: Negotiation Engine (TDD)

**Files:**
- Create: `tests/negotiation.test.ts`
- Create: `src/services/negotiation.service.ts`
- Create: `src/routes/negotiation.routes.ts`

- [ ] **Step 1: Write failing negotiation tests**

Create `tests/negotiation.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { evaluateOffer } from '../src/services/negotiation.service.js';

describe('evaluateOffer', () => {
  const loadboardRate = 2200;
  const maxRate = 2600;

  it('accepts when carrier offer is at or below max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2500,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2500);
  });

  it('accepts when carrier offer exactly equals max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2600,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2600);
  });

  it('accepts when carrier offer is below loadboard_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2000,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('accept');
    expect(result.agreed_rate).toBe(2000);
  });

  it('counters on round 1 when offer exceeds max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2800,
      maxRate,
      loadboardRate,
      round: 1,
    });
    expect(result.decision).toBe('counter');
    expect(result.counter_rate).toBeDefined();
    expect(result.counter_rate!).toBeGreaterThan(loadboardRate);
    expect(result.counter_rate!).toBeLessThanOrEqual(maxRate);
  });

  it('counters on round 2 higher than round 1', () => {
    const r1 = evaluateOffer({ carrierOffer: 2800, maxRate, loadboardRate, round: 1 });
    const r2 = evaluateOffer({ carrierOffer: 2800, maxRate, loadboardRate, round: 2 });
    expect(r1.decision).toBe('counter');
    expect(r2.decision).toBe('counter');
    expect(r2.counter_rate!).toBeGreaterThan(r1.counter_rate!);
  });

  it('rejects on round 3 when offer still exceeds max_rate', () => {
    const result = evaluateOffer({
      carrierOffer: 2800,
      maxRate,
      loadboardRate,
      round: 3,
    });
    expect(result.decision).toBe('reject');
    expect(result.agreed_rate).toBeUndefined();
    expect(result.counter_rate).toBeUndefined();
  });

  it('never includes max_rate, ceiling, or similar phrases in agent_message', () => {
    const forbidden = ['max_rate', 'max rate', 'ceiling', 'my max', 'go up to', 'highest'];
    const scenarios = [
      { carrierOffer: 2500, round: 1 },
      { carrierOffer: 2800, round: 1 },
      { carrierOffer: 2800, round: 2 },
      { carrierOffer: 2800, round: 3 },
    ];
    for (const s of scenarios) {
      const result = evaluateOffer({ ...s, maxRate, loadboardRate });
      const msg = result.agent_message.toLowerCase();
      for (const word of forbidden) {
        expect(msg).not.toContain(word);
      }
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/negotiation.test.ts`
Expected: FAIL — cannot find module `../src/services/negotiation.service.js`

- [ ] **Step 3: Implement negotiation service**

Create `src/services/negotiation.service.ts`:

```typescript
export interface NegotiationInput {
  carrierOffer: number;
  maxRate: number;
  loadboardRate: number;
  round: number;
}

export interface NegotiationResult {
  decision: 'accept' | 'counter' | 'reject';
  agreed_rate?: number;
  counter_rate?: number;
  agent_message: string;
}

export function evaluateOffer(input: NegotiationInput): NegotiationResult {
  const { carrierOffer, maxRate, loadboardRate, round } = input;

  if (carrierOffer <= maxRate) {
    return {
      decision: 'accept',
      agreed_rate: carrierOffer,
      agent_message: `I can make that work at $${carrierOffer.toLocaleString()}.`,
    };
  }

  if (round >= 3) {
    return {
      decision: 'reject',
      agent_message:
        'I appreciate the counter, but I am not able to make that rate work on this load. Thanks for calling in, and please check back with us for future opportunities.',
    };
  }

  const stepFactor = round === 1 ? 0.4 : 0.7;
  const counterRate = Math.round(loadboardRate + (maxRate - loadboardRate) * stepFactor);

  return {
    decision: 'counter',
    counter_rate: counterRate,
    agent_message: `I cannot get to $${carrierOffer.toLocaleString()}, but I can offer $${counterRate.toLocaleString()} on this load.`,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/negotiation.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Create src/routes/negotiation.routes.ts**

```typescript
import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { evaluateNegotiationSchema } from '../schemas/negotiation.schemas.js';
import { evaluateOffer } from '../services/negotiation.service.js';
import { getLoad } from '../tms/tmsCommands.js';

export async function negotiationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/negotiation/evaluate', async (request, reply) => {
    const body = evaluateNegotiationSchema.parse(request.body);

    const loadResult = await getLoad(body.load_id);
    if (!loadResult.ok) {
      return reply.status(502).send({
        error: loadResult.reason,
        message: loadResult.message,
      });
    }

    const { max_rate, loadboard_rate } = loadResult.load;

    const result = evaluateOffer({
      carrierOffer: body.carrier_offer,
      maxRate: max_rate,
      loadboardRate: loadboard_rate,
      round: body.round,
    });

    return result;
  });
}
```

- [ ] **Step 6: Register in server.ts**

Add import:

```typescript
import { negotiationRoutes } from './routes/negotiation.routes.js';
```

Inside `buildApp()`:

```typescript
app.register(negotiationRoutes);
```

- [ ] **Step 7: Verify types compile and all tests pass**

Run: `npx tsc --noEmit && npx vitest run`
Expected: No type errors, all tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/services/negotiation.service.ts src/routes/negotiation.routes.ts tests/negotiation.test.ts src/server.ts
git commit -m "feat: negotiation engine with TDD, max_rate enforcement"
```

---

### Task 9: Call Events Route

**Files:**
- Create: `src/routes/call-events.routes.ts`
- Create: `src/schemas/call-events.schemas.ts`

- [ ] **Step 1: Create src/schemas/call-events.schemas.ts**

```typescript
import { z } from 'zod';

export const callEventSchema = z.object({
  call_id: z.string().min(1),
  event_type: z.string().min(1),
  mc_number: z.string().optional(),
  load_id: z.string().optional(),
  agreed_rate: z.number().optional(),
  outcome: z.string().optional(),
  notes: z.string().optional(),
});
```

- [ ] **Step 2: Create src/routes/call-events.routes.ts**

```typescript
import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { callEventSchema } from '../schemas/call-events.schemas.js';
import { logger } from '../utils/logger.js';

export async function callEventsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/call-events', async (request) => {
    const body = callEventSchema.parse(request.body);
    logger.info({ callEvent: body }, 'Call event logged');
    return { logged: true };
  });
}
```

- [ ] **Step 3: Register in server.ts**

Add import:

```typescript
import { callEventsRoutes } from './routes/call-events.routes.js';
```

Inside `buildApp()`:

```typescript
app.register(callEventsRoutes);
```

- [ ] **Step 4: Verify types compile and all tests pass**

Run: `npx tsc --noEmit && npx vitest run`
Expected: No type errors, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/schemas/call-events.schemas.ts src/routes/call-events.routes.ts src/server.ts
git commit -m "feat: call events logging endpoint"
```

---

### Task 10: Dockerfile & Docker Compose

**Files:**
- Create: `Dockerfile`
- Create: `docker-compose.yml`

- [ ] **Step 1: Create Dockerfile**

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
EXPOSE 8080
CMD ["node", "dist/server.js"]
```

- [ ] **Step 2: Create docker-compose.yml**

```yaml
services:
  backend:
    build: .
    ports:
      - "${PORT:-8080}:${PORT:-8080}"
    env_file:
      - .env
    restart: unless-stopped
```

- [ ] **Step 3: Verify Docker build succeeds**

Run: `docker build -t carrier-sales-backend .`
Expected: Build completes successfully.

- [ ] **Step 4: Commit**

```bash
git add Dockerfile docker-compose.yml
git commit -m "feat: Dockerfile and docker-compose for deployment"
```

---

### Task 11: Final Verification & README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass (tmsParser + negotiation).

- [ ] **Step 2: Run type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Start server and smoke-test health endpoint**

Run: `npx tsx src/server.ts &`
Run: `curl http://localhost:8080/health`
Expected: `{"ok":true,"service":"carrier-sales-backend","timestamp":"..."}`

Run: `curl -X POST http://localhost:8080/loads/search -H "Content-Type: application/json" -d '{"mc_number":"123"}'`
Expected: `{"error":"missing_api_key"}` (401 — confirms auth works)

Kill server.

- [ ] **Step 4: Create README.md**

```markdown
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

- OTP is mocked — no real SMS is sent. Codes are logged in dev mode for testing.
- OTP codes are stored in-memory and lost on restart.
- FMCSA response parsing assumes the SAFER Web API response shape.
```

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: add README with setup, API, and architecture overview"
```
