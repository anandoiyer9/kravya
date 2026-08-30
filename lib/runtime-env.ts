import { env } from "cloudflare:workers";

export type KrayaEnv = {
  DB: D1Database;
  EVIDENCE?: R2Bucket;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_AGENTIC_COMMERCE_ENABLED?: string;
  KRAYA_PUBLIC_ORIGIN?: string;
  WEILLIPTIC_ACCOUNT_EXPORT?: string;
  WEILLIPTIC_SENTINEL_URL?: string;
  WEILLIPTIC_AUDITOR_SERVICE_NAME?: string;
};

export function runtimeEnv(): KrayaEnv {
  const bound = env as unknown as KrayaEnv;
  if (bound.WEILLIPTIC_ACCOUNT_EXPORT || typeof process === "undefined") return bound;
  return {
    ...bound,
    WEILLIPTIC_ACCOUNT_EXPORT: process.env.WEILLIPTIC_ACCOUNT_EXPORT,
    WEILLIPTIC_SENTINEL_URL: process.env.WEILLIPTIC_SENTINEL_URL,
    WEILLIPTIC_AUDITOR_SERVICE_NAME: process.env.WEILLIPTIC_AUDITOR_SERVICE_NAME,
  };
}
