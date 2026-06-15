import { z } from 'zod';

export const callEventSchema = z.object({
  call_id: z.string().min(1),
  event_type: z.string().min(1),
  mc_number: z.string().optional(),
  load_id: z.string().optional(),
  agreed_rate: z.number().optional(),
  outcome: z.string().optional(),
  notes: z.string().optional(),
});
