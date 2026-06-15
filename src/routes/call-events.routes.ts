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
