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
): { sent: true; otp_session_id: string; expires_in_seconds: number; code: string; phone: string } | { sent: false; reason: string } {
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
    code,
    phone,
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
