import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

const envSchema = z.object({
  PORT: z.coerce.number().default(8080),
  BACKEND_API_KEY: z.string().min(1),
  TMS_HOST: z.string().min(1),
  TMS_PORT: z.coerce.number(),
  TMS_AUTH_TOKEN: z.string().min(1),
  TMS_TIMEOUT_MS: z.coerce.number().default(8000),
  TMS_MAX_RETRIES: z.coerce.number().default(2),
  FMCSA_API_KEY: z.string().min(1),
  FMCSA_BASE_URL: z.string().min(1),
  OTP_TTL_SECONDS: z.coerce.number().default(300),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export const config = envSchema.parse(process.env);
export type Config = z.infer<typeof envSchema>;
