import { z } from 'zod';

export const verifyCarrierSchema = z.object({
  mc_number: z.string().min(1),
});

export const sendOtpSchema = z.object({
  mc_number: z.string().min(1),
  phone: z.string().min(1),
});

export const verifyOtpSchema = z.object({
  otp_session_id: z.string().min(1),
  code: z.string().min(1),
});
