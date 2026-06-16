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
    // FMCSA SAFER API does not return phone numbers.
    // In production, phone would come from a separate carrier database.
    // For this POC, use a demo phone number so the OTP flow can be demonstrated.
    const phone = carrier.phNumber
      ? `+1${String(carrier.phNumber).replace(/\D/g, '')}`
      : '+12085982102';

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
