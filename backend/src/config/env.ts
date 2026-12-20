import "dotenv/config";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default("0.0.0.0"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  SESSION_COOKIE_NAME: z.string().min(1).default("gs_session"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  COOKIE_SECURE: booleanString,
  COOKIE_DOMAIN: z.string().optional(),
  CORS_ORIGIN: z.string().url().default("http://localhost:3000"),
  QR_HMAC_SECRET: z.string().optional(),
  OMR_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  REDIS_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid backend environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

// Fail closed in production: cookies must always have the Secure flag.
if (parsed.data.NODE_ENV === "production" && !parsed.data.COOKIE_SECURE) {
  console.error("COOKIE_SECURE must be true in production.");
  process.exit(1);
}

// Fail closed in production: QR HMAC secret must be strong and non-placeholder.
if (
  parsed.data.NODE_ENV === "production" &&
  (!parsed.data.QR_HMAC_SECRET ||
    parsed.data.QR_HMAC_SECRET.length < 32 ||
    parsed.data.QR_HMAC_SECRET.startsWith("CHANGE_ME"))
) {
  console.error("QR_HMAC_SECRET must be set (>= 32 chars) in production.");
  process.exit(1);
}

export const env: Env = parsed.data;
