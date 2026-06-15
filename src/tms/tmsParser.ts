import type { TmsResponse } from './tmsTypes.js';

export function sanitize(value: string): string {
  return value.replace(/[|\r\n]/g, '');
}

export function parseFields(line: string): Record<string, string> {
  const result: Record<string, string> = {};
  const parts = line.split('|');
  let lastKey: string | null = null;

  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) {
      // No colon: append to previous key's value only if no KEY:VALUE segment follows
      if (lastKey !== null) {
        // Only append if there's no subsequent KEY:VALUE segment after this
        const subsequentParts = parts.slice(parts.indexOf(part) + 1);
        const hasSubsequentKey = subsequentParts.some(p => p.indexOf(':') !== -1);
        if (!hasSubsequentKey) {
          result[lastKey] = sanitize(result[lastKey] + part.trimEnd());
        }
        // If there is a subsequent key, this is garbage — skip it
      }
      continue;
    }
    const key = part.substring(0, colonIdx).trim();
    const value = part.substring(colonIdx + 1).trimEnd();
    result[key] = sanitize(value);
    lastKey = key;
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
