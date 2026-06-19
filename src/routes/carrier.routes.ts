import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { verifyCarrierSchema, sendOtpSchema, verifyOtpSchema } from '../schemas/carrier.schemas.js';
import { verifyCarrier } from '../services/fmcsa.service.js';
import { sendOtp, verifyOtp } from '../services/otp.service.js';

export async function carrierRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/carrier/verify', async (request) => {
    const body = verifyCarrierSchema.parse(request.body);
    return verifyCarrier(body.mc_number);
  });

  app.post('/carrier/send-otp', async (request) => {
    const body = sendOtpSchema.parse(request.body);
    return sendOtp(body.mc_number, body.phone);
  });

  app.post('/carrier/verify-otp', async (request) => {
    const body = verifyOtpSchema.parse(request.body);
    const identifier = body.otp_session_id || body.mc_number!;
    return verifyOtp(identifier, body.code);
  });
}
