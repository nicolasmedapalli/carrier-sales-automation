import Fastify from 'fastify';
import { config } from './config.js';
import { logger } from './utils/logger.js';
import { errorHandler } from './middleware/error.middleware.js';
import { authMiddleware } from './middleware/auth.middleware.js';
import { healthRoutes } from './routes/health.routes.js';
import { tmsRoutes } from './routes/tms.routes.js';
import { loadsRoutes } from './routes/loads.routes.js';
import { carrierRoutes } from './routes/carrier.routes.js';
import { negotiationRoutes } from './routes/negotiation.routes.js';
import { callEventsRoutes } from './routes/call-events.routes.js';

export function buildApp() {
  const app = Fastify({ loggerInstance: logger });
  app.setErrorHandler(errorHandler);
  app.register(healthRoutes);
  app.register(tmsRoutes);
  app.register(loadsRoutes);
  app.register(carrierRoutes);
  app.register(negotiationRoutes);
  app.register(callEventsRoutes);
  return app;
}

async function start() {
  const app = buildApp();
  try {
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
