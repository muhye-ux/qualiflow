import { z } from "zod";

export const APP_ENVS = ["development", "test", "demo", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const envSchema = z.object({
  APP_ENV: z.enum(APP_ENVS).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATA_REGION: z.enum(["eu", "us"]).default("eu"),
  DATABASE_URL: z.string().min(1),
  DATABASE_ADMIN_URL: z.string().min(1).optional(),
  DATABASE_AUTH_URL: z.string().min(1).optional(),
  EMAIL_TRANSPORT: z.enum(["resend", "smtp", "file", "console"]).default("console"),
  EMAIL_FILE_DIR: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("QualiFlow <notifications@example.com>"),
  SMTP_DEV_URL: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("eu-central-1"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Parse and validate environment variables. Throws with a readable message on error. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.APP_ENV === "production") {
    const missing = (["AUTH_SECRET", "RESEND_API_KEY", "S3_BUCKET", "DATABASE_AUTH_URL"] as const).filter((k) => !env[k]);
    if (missing.length) throw new Error(`Missing required production settings: ${missing.join(", ")}`);
    if (env.AUTH_SECRET && env.AUTH_SECRET.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
    if (env.EMAIL_TRANSPORT !== "resend") throw new Error("EMAIL_TRANSPORT must be resend in production");
  }
  return env;
}

/** Demo data may only ever be loaded outside production (SPEC s.13). */
export function assertDemoDataAllowed(appEnv: string | undefined): void {
  if (appEnv === "production" || appEnv === "staging") {
    throw new Error(`Refusing to load demo data when APP_ENV=${appEnv}`);
  }
}
