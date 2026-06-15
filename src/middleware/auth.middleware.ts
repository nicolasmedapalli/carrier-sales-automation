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
