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
