import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { resetPassword, verifyEmail } from "@qualiflow/email";
import { getAuthPool } from "./db";
import { emailSender } from "./email";
import { env } from "./env";

const ts = { createdAt: "created_at", updatedAt: "updated_at" } as const;

export const auth = betterAuth({
  appName: "QualiFlow",
  baseURL: env().APP_URL,
  secret: env().AUTH_SECRET,
  database: getAuthPool(),
  advanced: {
    database: { generateId: "uuid" },
    useSecureCookies: env().APP_URL.startsWith("https://"),
    cookiePrefix: "qf",
  },
  user: {
    modelName: "users",
    fields: { emailVerified: "email_verified", ...ts },
  },
  session: {
    modelName: "auth_sessions",
    fields: { userId: "user_id", expiresAt: "expires_at", ipAddress: "ip_address", userAgent: "user_agent", ...ts },
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily while active
  },
  account: {
    modelName: "auth_accounts",
    fields: {
      userId: "user_id", accountId: "account_id", providerId: "provider_id", accessToken: "access_token",
      refreshToken: "refresh_token", idToken: "id_token", accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at", ...ts,
    },
  },
  verification: {
    modelName: "auth_verifications",
    fields: { expiresAt: "expires_at", ...ts },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      const m = resetPassword({ name: user.name, url });
      await emailSender().send({ to: user.email, ...m, tags: { type: "reset_password" } });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      const m = verifyEmail({ name: user.name, url });
      await emailSender().send({ to: user.email, ...m, tags: { type: "verify_email" } });
    },
  },
  rateLimit: {
    enabled: env().APP_ENV !== "test",
    storage: "database",
    modelName: "auth_rate_limits",
    fields: { lastRequest: "last_request" },
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
    },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
