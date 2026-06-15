import { z } from 'zod';

export const evaluateNegotiationSchema = z.object({
  load_id: z.string().min(1),
  round: z.number().int().min(1).max(3),
  carrier_offer: z.number().positive(),
  last_broker_offer: z.number().positive(),
});
