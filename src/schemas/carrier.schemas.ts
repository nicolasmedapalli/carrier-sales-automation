import { z } from 'zod';

export const verifyCarrierSchema = z.object({
  mc_number: z.string().min(1),
});

export const sendOtpSchema = z.object({
  mc_number: z.string().min(1),
  phone: z.string().min(1),
});

export const verifyOtpSchema = z.object({
  otp_session_id: z.string().optional(),
  mc_number: z.string().optional(),
  code: z.string().min(1),
}).refine(data => data.otp_session_id || data.mc_number, {
  message: 'Either otp_session_id or mc_number is required',
});
