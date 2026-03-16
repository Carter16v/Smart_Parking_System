import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  FRONTEND_URL: z.string().url().optional().default("http://localhost:3000"),
  BACKUP_COMMAND: z.string().optional(),
  BACKUP_OUTPUT_PATH: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_CURRENCY: z.string().optional().default("usd"),
  ECOCASH_API_KEY: z.string().optional(),
  ECOCASH_MERCHANT_ID: z.string().optional(),
  ECOCASH_RETURN_URL: z.string().url().optional(),
  ECOCASH_CALLBACK_URL: z.string().url().optional(),
  ECOCASH_BRAND_NAME: z.string().optional(),
  ECOCASH_MERCHANT_NAME: z.string().optional(),
  ECOCASH_ENVIRONMENT: z.enum(["sandbox", "production"]).optional().default("sandbox"),
  ML_GUIDANCE_ENABLED: z.coerce.boolean().optional().default(false),
  ML_GUIDANCE_URL: z.string().url().optional(),
  ML_GUIDANCE_TIMEOUT_MS: z.coerce.number().int().positive().optional().default(2500),
  OCCUPANCY_SNAPSHOT_AUTO_CAPTURE: z.coerce.boolean().optional().default(true),
  OCCUPANCY_SNAPSHOT_INTERVAL_SECONDS: z.coerce.number().int().positive().optional().default(300),
  PREBOOK_HOLD_MINUTES: z.coerce.number().int().positive().optional().default(10),
  PREBOOK_SWEEP_INTERVAL_SECONDS: z.coerce.number().int().positive().optional().default(30),
  FCM_SERVER_KEY: z.string().optional(),
  TOMTOM_API_KEY: z.string().optional(),
  TOMTOM_FLOW_BASE_URL: z
    .string()
    .url()
    .optional()
    .default("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"),
});

export const env = schema.parse(process.env);
