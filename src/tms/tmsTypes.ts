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
