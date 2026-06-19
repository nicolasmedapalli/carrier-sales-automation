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
    origin: `${record['ORIG_CITY'] || ''}${record['ORIG_STATE'] ? ', ' + record['ORIG_STATE'] : ''}`.trim(),
    destination: `${record['DEST_CITY'] || ''}${record['DEST_STATE'] ? ', ' + record['DEST_STATE'] : ''}`.trim(),
    pickup_datetime: record['PICKUP_DT'] || '',
    delivery_datetime: record['DELIVERY_DT'] || '',
    equipment_type: record['EQTYPE'] || '',
    loadboard_rate: parseFloat(record['RATE'] || '0'),
    max_rate: parseFloat(record['MAX_BUY'] || '0'),
    weight: parseFloat(record['WEIGHT'] || '0'),
    commodity_type: record['COMMODITY'] || '',
    num_of_pieces: parseInt(record['PIECES'] || '0', 10),
    miles: parseFloat(record['MILES'] || '0'),
    dimensions: record['DIMS'] || '',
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
    ORIG_CITY: origin.replace(/,\s*[A-Z]{2}$/i, '').trim(),
    DEST_CITY: destination.replace(/,\s*[A-Z]{2}$/i, '').trim(),
  };
  if (equipmentType) {
    fields['EQTYPE'] = equipmentType.toUpperCase().replace('DRY VAN', 'DRY_VAN');
  }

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
