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
