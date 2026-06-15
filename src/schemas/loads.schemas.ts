import { z } from 'zod';

export const searchLoadsSchema = z.object({
  mc_number: z.string().min(1),
  origin: z.string().min(1),
  destination: z.string().min(1),
  equipment_type: z.string().min(1),
  pickup_date: z.string().optional(),
});

export const getLoadSchema = z.object({
  load_id: z.string().min(1),
});

export const bookLoadSchema = z.object({
  load_id: z.string().min(1),
  mc_number: z.string().min(1),
  agreed_rate: z.number().positive(),
});
