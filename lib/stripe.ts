import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  approvals,
  basketVersions,
  checkoutSessions,
  missions,
  orders,
  webhookEvents,
} from "../db/schema";
import type { BasketItem, RuntimeStatus } from "./contracts";
import { id, isoNow, sha256 } from "./crypto";
import { appendAudit, appendEvidence } from "./ledger";
import { runtimeEnv } from "./runtime-env";
import { ensureDatabase } from "./bootstrap";
import { weillipticConfigured } from "./weilliptic";

export class PaymentProviderError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "PaymentProviderError";
  }
}

export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  const env = runtimeEnv();
  try {
    await ensureDatabase();
    return {
      database: "ready",
      openai: env.OPENAI_API_KEY ? "configured" : "not_configured",
      stripe: env.STRIPE_SECRET_KEY ? "configured" : "not_configured",
      stripeWebhook: env.STRIPE_WEBHOOK_SECRET ? "configured" : "not_configured",
      agenticCommerce:
        env.STRIPE_AGENTIC_COMMERCE_ENABLED === "true" ? "entitled" : "not_enabled",
      weilliptic: weillipticConfigured() ? "configured" : "not_configured",
      model: env.OPENAI_MODEL || "gpt-5.6-luna",
    };
  } catch {
    return {
      database: "unavailable",
      openai: env.OPENAI_API_KEY ? "configured" : "not_configured",
      stripe: env.STRIPE_SECRET_KEY ? "configured" : "not_configured",
      stripeWebhook: env.STRIPE_WEBHOOK_SECRET ? "configured" : "not_configured",
      agenticCommerce:
        env.STRIPE_AGENTIC_COMMERCE_ENABLED === "true" ? "entitled" : "not_enabled",
      weilliptic: weillipticConfigured() ? "configured" : "not_configured",
      model: env.OPENAI_MODEL || "gpt-5.6-luna",
    };
  }
}

function addLineItem(
  params: URLSearchParams,
  item: BasketItem,
  index: number,
) {
  params.set(`line_items[${index}][quantity]`, String(item.quantity));
  params.set(`line_items[${index}][price_data][currency]`, item.currency);
  params.set(`line_items[${index}][price_data][unit_amount]`, String(item.priceCents));
  params.set(`line_items[${index}][price_data][product_data][name]`, item.name);
  params.set(
    `line_items[${index}][price_data][product_data][description]`,
    `${item.merchantName} · ${item.sku} · ${item.color}`,
  );
  params.set(`line_items[${index}][price_data][product_data][metadata][kraya_offer_id]`, item.offerId);
  params.set(`line_items[${index}][price_data][product_data][metadata][catalog_version]`, item.catalogVersion);
}

export async function createStripeCheckout(missionId: string) {
  await ensureDatabase();
  const env = runtimeEnv();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new PaymentProviderError("mission_not_found", "Mission not found");
  if (mission.status === "checkout_created") {
    const [existing] = await db
      .select()
      .from(checkoutSessions)
      .where(
        and(
          eq(checkoutSessions.missionId, missionId),
          eq(checkoutSessions.status, "open"),
        ),
      )
      .limit(1);
    if (existing) return existing;
  }
  if (mission.status !== "approved" || !mission.activeBasketId) {
    throw new PaymentProviderError(
      "purchase_authority_missing",
      `Checkout requires an approved basket; mission is ${mission.status}`,
    );
  }
  const [approval] = await db
    .select()
    .from(approvals)
    .where(
      and(eq(approvals.missionId, missionId), eq(approvals.status, "approved")),
    )
    .limit(1);
  const [basket] = await db
    .select()
    .from(basketVersions)
    .where(eq(basketVersions.id, mission.activeBasketId))
    .limit(1);
  if (!approval || !basket) {
    throw new PaymentProviderError("purchase_authority_missing", "Approved basket record is incomplete");
  }
  if (Date.parse(approval.expiresAt) <= Date.now()) {
    throw new PaymentProviderError("purchase_authority_expired", "Customer approval has expired");
  }
  if (
    approval.basketId !== basket.id ||
    approval.amountCents !== basket.totalCents ||
    approval.currency !== basket.currency
  ) {
    throw new PaymentProviderError(
      "purchase_authority_mismatch",
      "Checkout amount or basket does not match the customer approval",
    );
  }

  if (!env.STRIPE_SECRET_KEY) {
    await appendAudit({
      missionId,
      actorType: "provider",
      actorId: "stripe",
      action: "checkout.blocked",
      payload: { reason: "stripe_not_configured", stripeContacted: false },
    });
    throw new PaymentProviderError(
      "stripe_not_configured",
      "Stripe test credentials are not configured. Kraya will not fabricate a successful payment.",
    );
  }

  const items = JSON.parse(basket.itemsJson) as BasketItem[];
  const origin = (env.KRAYA_PUBLIC_ORIGIN || "http://localhost:3000").replace(/\/$/, "");
  const params = new URLSearchParams({
    mode: "payment",
    client_reference_id: missionId,
    success_url: `${origin}/?mission=${encodeURIComponent(missionId)}&checkout=success`,
    cancel_url: `${origin}/?mission=${encodeURIComponent(missionId)}&checkout=cancelled`,
    "metadata[kraya_mission_id]": missionId,
    "metadata[kraya_approval_id]": approval.id,
    "metadata[kraya_basket_hash]": basket.basketHash,
    "payment_intent_data[metadata][kraya_mission_id]": missionId,
    "payment_intent_data[metadata][kraya_approval_id]": approval.id,
  });
  items.forEach((item, index) => addLineItem(params, item, index));
  if (basket.shippingCents > 0) {
    const index = items.length;
    params.set(`line_items[${index}][quantity]`, "1");
    params.set(`line_items[${index}][price_data][currency]`, basket.currency);
    params.set(`line_items[${index}][price_data][unit_amount]`, String(basket.shippingCents));
    params.set(`line_items[${index}][price_data][product_data][name]`, "Merchant delivery");
  }
  if (basket.taxCents > 0) {
    const index = items.length + 1;
    params.set(`line_items[${index}][quantity]`, "1");
    params.set(`line_items[${index}][price_data][currency]`, basket.currency);
    params.set(`line_items[${index}][price_data][unit_amount]`, String(basket.taxCents));
    params.set(`line_items[${index}][price_data][product_data][name]`, "Estimated tax");
  }

  const stripeResponse = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `kraya-checkout-${approval.id}`,
    },
    body: params,
  });
  const stripeBody = (await stripeResponse.json()) as Record<string, unknown>;
  if (!stripeResponse.ok) {
    await appendAudit({
      missionId,
      actorType: "provider",
      actorId: "stripe",
      action: "checkout.provider_failed",
      payload: { httpStatus: stripeResponse.status, approvalId: approval.id },
    });
    throw new PaymentProviderError(
      "stripe_checkout_failed",
      `Stripe returned HTTP ${stripeResponse.status}`,
    );
  }
  if (typeof stripeBody.id !== "string" || typeof stripeBody.url !== "string") {
    throw new PaymentProviderError("stripe_response_invalid", "Stripe returned an incomplete Checkout Session");
  }
  const checkoutId = id("checkout");
  const [checkout] = await db
    .insert(checkoutSessions)
    .values({
      id: checkoutId,
      missionId,
      approvalId: approval.id,
      provider: "stripe-checkout",
      externalId: stripeBody.id,
      status: "open",
      amountCents: basket.totalCents,
      currency: basket.currency,
      checkoutUrl: stripeBody.url,
      paymentIntentId:
        typeof stripeBody.payment_intent === "string" ? stripeBody.payment_intent : null,
      authorityHash: approval.approvalHash,
      createdAt: isoNow(),
      updatedAt: isoNow(),
    })
    .returning();
  await db
    .update(missions)
    .set({ status: "checkout_created", updatedAt: isoNow() })
    .where(eq(missions.id, missionId));
  await appendEvidence({
    missionId,
    kind: "stripe_checkout_session",
    classification: "restricted",
    body: {
      providerObjectId: stripeBody.id,
      approvalId: approval.id,
      basketHash: basket.basketHash,
      amountCents: basket.totalCents,
      currency: basket.currency,
    },
    metadata: { checkoutId, authorityHash: approval.approvalHash },
  });
  await appendAudit({
    missionId,
    actorType: "provider",
    actorId: "stripe",
    action: "checkout.session.created",
    payload: {
      checkoutId,
      externalId: stripeBody.id,
      approvalId: approval.id,
      amountCents: basket.totalCents,
    },
  });
  return checkout;
}

function parseStripeSignature(header: string) {
  const values = header.split(",").map((part) => part.trim().split("=", 2));
  const timestamp = values.find(([key]) => key === "t")?.[1];
  const signatures = values.filter(([key]) => key === "v1").map(([, value]) => value);
  return { timestamp, signatures };
}

function equalHex(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

async function hmacHex(secret: string, payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyStripeWebhook(rawBody: string, signatureHeader: string) {
  const secret = runtimeEnv().STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new PaymentProviderError(
      "stripe_webhook_not_configured",
      "Stripe webhook verification secret is not configured",
    );
  }
  const { timestamp, signatures } = parseStripeSignature(signatureHeader);
  if (!timestamp || signatures.length === 0) {
    throw new PaymentProviderError("stripe_signature_invalid", "Stripe signature header is malformed");
  }
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) {
    throw new PaymentProviderError("stripe_signature_stale", "Stripe webhook timestamp is outside tolerance");
  }
  const expected = await hmacHex(secret, `${timestamp}.${rawBody}`);
  if (!signatures.some((candidate) => equalHex(candidate, expected))) {
    throw new PaymentProviderError("stripe_signature_invalid", "Stripe webhook signature does not verify");
  }
}

type StripeEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

export async function ingestStripeWebhook(rawBody: string, signatureHeader: string) {
  await ensureDatabase();
  await verifyStripeWebhook(rawBody, signatureHeader);
  const event = JSON.parse(rawBody) as StripeEvent;
  if (!event.id || !event.type || !event.data?.object) {
    throw new PaymentProviderError("stripe_event_invalid", "Stripe event shape is invalid");
  }
  const db = getDb();
  const [existing] = await db
    .select()
    .from(webhookEvents)
    .where(eq(webhookEvents.providerEventId, event.id))
    .limit(1);
  if (existing) return { duplicate: true, status: existing.status };
  const payloadHash = await sha256(rawBody);
  await db.insert(webhookEvents).values({
    providerEventId: event.id,
    eventType: event.type,
    payloadHash,
    status: "received",
  });

  const object = event.data.object;
  const metadata =
    object.metadata && typeof object.metadata === "object"
      ? (object.metadata as Record<string, unknown>)
      : {};
  const missionId =
    typeof metadata.kraya_mission_id === "string"
      ? metadata.kraya_mission_id
      : typeof object.client_reference_id === "string"
        ? object.client_reference_id
        : null;

  if (!missionId) {
    await db
      .update(webhookEvents)
      .set({ status: "ignored", processedAt: isoNow() })
      .where(eq(webhookEvents.providerEventId, event.id));
    return { duplicate: false, status: "ignored" };
  }
  const externalId = typeof object.id === "string" ? object.id : null;
  const [checkout] = externalId
    ? await db
        .select()
        .from(checkoutSessions)
        .where(
          and(
            eq(checkoutSessions.missionId, missionId),
            eq(checkoutSessions.externalId, externalId),
          ),
        )
        .limit(1)
    : [];

  if (event.type === "checkout.session.completed" && checkout) {
    const paymentIntentId =
      typeof object.payment_intent === "string" ? object.payment_intent : null;
    await db
      .update(checkoutSessions)
      .set({ status: "paid", paymentIntentId, updatedAt: isoNow() })
      .where(eq(checkoutSessions.id, checkout.id));
    await db
      .update(missions)
      .set({ status: "paid", updatedAt: isoNow() })
      .where(eq(missions.id, missionId));
    const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
    const [basket] = mission?.activeBasketId
      ? await db
          .select()
          .from(basketVersions)
          .where(eq(basketVersions.id, mission.activeBasketId))
          .limit(1)
      : [];
    if (basket) {
      const items = JSON.parse(basket.itemsJson) as BasketItem[];
      for (const merchantId of [...new Set(items.map((item) => item.merchantId))]) {
        const amountCents = items
          .filter((item) => item.merchantId === merchantId)
          .reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
        await db.insert(orders).values({
          id: id("order"),
          missionId,
          checkoutId: checkout.id,
          merchantId,
          status: "payment_confirmed",
          amountCents,
          currency: basket.currency,
          externalRef: paymentIntentId,
          createdAt: isoNow(),
          updatedAt: isoNow(),
        });
      }
    }
    await appendAudit({
      missionId,
      actorType: "provider",
      actorId: "stripe",
      action: "payment.confirmed_by_webhook",
      payload: { eventId: event.id, checkoutId: checkout.id, paymentIntentId, payloadHash },
    });
  } else if (["checkout.session.expired", "payment_intent.payment_failed"].includes(event.type)) {
    if (checkout) {
      await db
        .update(checkoutSessions)
        .set({ status: event.type === "checkout.session.expired" ? "expired" : "failed", updatedAt: isoNow() })
        .where(eq(checkoutSessions.id, checkout.id));
    }
    await appendAudit({
      missionId,
      actorType: "provider",
      actorId: "stripe",
      action: "payment.provider_event",
      payload: { eventId: event.id, eventType: event.type, payloadHash },
    });
  }

  await db
    .update(webhookEvents)
    .set({ status: "processed", processedAt: isoNow() })
    .where(eq(webhookEvents.providerEventId, event.id));
  return { duplicate: false, status: "processed", missionId };
}
