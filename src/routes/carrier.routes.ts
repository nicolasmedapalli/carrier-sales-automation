import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { verifyCarrierSchema } from '../schemas/carrier.schemas.js';
import { verifyCarrier } from '../services/fmcsa.service.js';

export async function carrierRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/carrier/verify', async (request) => {
    const body = verifyCarrierSchema.parse(request.body);
    return verifyCarrier(body.mc_number);
  });
}
