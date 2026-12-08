import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum([
      "development",
      "test",
      "production"
    ])
    .default("development"),

  HOST:
    z.string()
      .default("0.0.0.0"),

  PORT:
    z.coerce
      .number()
      .int()
      .positive()
      .default(3333),

  DATABASE_URL:
    z.string()
      .optional(),

  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce
  .number()
  .int()
  .positive()
  .max(60_000)
  .default(15_000),

  CORS_ORIGIN:
    z.string()
      .default("*"),

  TRUST_PROXY:
    z.string()
      .default("false"),

  CLIENT_IP_HEADER:
    z.string()
      .default(""),

  RATE_LIMIT_MAX:
    z.coerce
      .number()
      .int()
      .positive()
      .default(120),

  RATE_LIMIT_WINDOW:
    z.string()
      .default("1 minute"),

    CACHE_MAX_AGE_SECONDS:
      z.coerce
        .number()
        .int()
        .nonnegative()
        .default(86400),

    CACHE_STALE_WHILE_REVALIDATE_SECONDS:
      z.coerce
        .number()
        .int()
        .nonnegative()
        .default(604800),

    CACHE_SEARCH_MAX_AGE_SECONDS:
      z.coerce
        .number()
        .int()
        .nonnegative()
        .default(3600),

    CACHE_SEARCH_STALE_WHILE_REVALIDATE_SECONDS:
      z.coerce
        .number()
        .int()
        .nonnegative()
        .default(86400)
});

export const env =
  envSchema.parse(process.env);
