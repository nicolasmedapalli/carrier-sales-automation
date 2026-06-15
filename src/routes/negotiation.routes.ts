import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { evaluateNegotiationSchema } from '../schemas/negotiation.schemas.js';
import { evaluateOffer } from '../services/negotiation.service.js';
import { getLoad } from '../tms/tmsCommands.js';

export async function negotiationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/negotiation/evaluate', async (request, reply) => {
    const body = evaluateNegotiationSchema.parse(request.body);

    const loadResult = await getLoad(body.load_id);
    if (!loadResult.ok) {
      return reply.status(502).send({
        error: loadResult.reason,
        message: loadResult.message,
      });
    }

    const { max_rate, loadboard_rate } = loadResult.load;

    const result = evaluateOffer({
      carrierOffer: body.carrier_offer,
      maxRate: max_rate,
      loadboardRate: loadboard_rate,
      round: body.round,
    });

    return result;
  });
}
