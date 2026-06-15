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
