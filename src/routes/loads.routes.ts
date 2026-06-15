import type { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { searchLoadsSchema, getLoadSchema, bookLoadSchema } from '../schemas/loads.schemas.js';
import { queryLoads, getLoad, bookLoad } from '../tms/tmsCommands.js';
import type { TmsLoadRecord } from '../tms/tmsTypes.js';

function stripMaxRate(load: TmsLoadRecord): Omit<TmsLoadRecord, 'max_rate'> {
  const { max_rate, ...safe } = load;
  return safe;
}

export async function loadsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', authMiddleware);

  app.post('/loads/search', async (request, reply) => {
    const body = searchLoadsSchema.parse(request.body);
    const result = await queryLoads(body.origin, body.destination, body.equipment_type, body.pickup_date);

    if (!result.ok) {
      return reply.status(502).send({ error: result.reason, message: result.message });
    }

    return { loads: result.loads.map(stripMaxRate) };
  });

  app.post('/loads/get', async (request, reply) => {
    const body = getLoadSchema.parse(request.body);
    const result = await getLoad(body.load_id);

    if (!result.ok) {
      return reply.status(result.reason === 'unknown_load' ? 404 : 502).send({
        error: result.reason,
        message: result.message,
      });
    }

    return { load: stripMaxRate(result.load) };
  });

  app.post('/loads/book', async (request, reply) => {
    const body = bookLoadSchema.parse(request.body);
    const result = await bookLoad(body.load_id, body.mc_number, body.agreed_rate);

    if (!result.ok) {
      const status = result.reason === 'already_booked' ? 409 : 502;
      return reply.status(status).send({
        booked: false,
        reason: result.reason,
      });
    }

    return {
      booked: true,
      load_id: result.booking.load_id,
      booking_reference: result.booking.booking_reference,
      agreed_rate: body.agreed_rate,
      status: result.booking.status || 'tentatively_reserved',
    };
  });
}
