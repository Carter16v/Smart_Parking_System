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
  TOMTOM_API_KEY: z.string().optional(),
  TOMTOM_FLOW_BASE_URL: z
    .string()
    .url()
    .optional()
    .default("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"),
});

export const env = schema.parse(process.env);
