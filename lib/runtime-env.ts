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
};

export function runtimeEnv(): KrayaEnv {
  const bound = env as unknown as KrayaEnv;
  return bound;
}
