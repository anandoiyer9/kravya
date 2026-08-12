import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { merchantCheckouts, merchants, products } from "../db/schema";
import { ensureDatabase } from "./bootstrap";
import { canonicalJson, id, isoNow, sha256 } from "./crypto";
import { runtimeEnv } from "./runtime-env";

type CheckoutItemRequest = { sku: string; quantity: number };

export class AcpError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "AcpError";
  }
}

export async function getMerchantCatalog(merchantId: string) {
  await ensureDatabase();
  const db = getDb();
  const [merchant] = await db.select().from(merchants).where(eq(merchants.id, merchantId)).limit(1);
  if (!merchant) throw new AcpError("merchant_not_found", "Merchant not found");
  const catalog = await db.select().from(products).where(eq(products.merchantId, merchantId));
  return {
    merchant: { id: merchant.id, name: merchant.name, networkId: merchant.networkId },
    catalogVersion: merchant.catalogVersion,
    products: catalog.map((product) => ({ ...product, metadata: JSON.parse(product.metadataJson) })),
  };
}

async function priceItems(merchantId: string, requested: CheckoutItemRequest[]) {
  if (!Array.isArray(requested) || requested.length === 0) {
    throw new AcpError("items_required", "At least one item is required");
  }
  const db = getDb();
  const catalog = await db.select().from(products).where(eq(products.merchantId, merchantId));
  return requested.map((request) => {
    const quantity = Number(request.quantity);
    const product = catalog.find((candidate) => candidate.sku === request.sku);
    if (!product) throw new AcpError("sku_not_found", `Unknown SKU ${request.sku}`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > product.inventory) {
      throw new AcpError("quantity_invalid", `Quantity is invalid for ${request.sku}`);
    }
    return {
      sku: product.sku,
      productId: product.id,
      name: product.name,
      quantity,
      unitPriceCents: product.priceCents,
      currency: product.currency,
      catalogVersion: product.catalogVersion,
    };
  });
}

export async function createMerchantCheckout(args: {
  merchantId: string;
  missionId?: string;
  items: CheckoutItemRequest[];
}) {
  await ensureDatabase();
  const db = getDb();
  const [merchant] = await db.select().from(merchants).where(eq(merchants.id, args.merchantId)).limit(1);
  if (!merchant) throw new AcpError("merchant_not_found", "Merchant not found");
  const items = await priceItems(args.merchantId, args.items);
  const subtotalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
  const checkoutId = id("mco");
  const [checkout] = await db.insert(merchantCheckouts).values({
    id: checkoutId,
    merchantId: args.merchantId,
    missionId: args.missionId ?? null,
    status: "ready_for_payment",
    itemsJson: canonicalJson(items),
    subtotalCents,
    totalCents: subtotalCents + merchant.shippingCents,
    currency: "usd",
    createdAt: isoNow(),
    updatedAt: isoNow(),
  }).returning();
  return presentMerchantCheckout(checkout);
}

function presentMerchantCheckout(checkout: typeof merchantCheckouts.$inferSelect) {
  return {
    ...checkout,
    items: JSON.parse(checkout.itemsJson),
    itemsJson: undefined,
    paymentTokenRef: checkout.paymentTokenRef ? "committed" : null,
  };
}

export async function getMerchantCheckout(merchantId: string, checkoutId: string) {
  await ensureDatabase();
  const [checkout] = await getDb().select().from(merchantCheckouts).where(and(
    eq(merchantCheckouts.id, checkoutId),
    eq(merchantCheckouts.merchantId, merchantId),
  )).limit(1);
  if (!checkout) throw new AcpError("checkout_not_found", "Merchant checkout not found");
  return presentMerchantCheckout(checkout);
}

export async function updateMerchantCheckout(args: {
  merchantId: string;
  checkoutId: string;
  items: CheckoutItemRequest[];
}) {
  const existing = await getMerchantCheckout(args.merchantId, args.checkoutId);
  if (existing.status !== "ready_for_payment") {
    throw new AcpError("checkout_not_mutable", `Checkout is ${existing.status}`);
  }
  const items = await priceItems(args.merchantId, args.items);
  const [merchant] = await getDb().select().from(merchants).where(eq(merchants.id, args.merchantId)).limit(1);
  const subtotalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
  const [updated] = await getDb().update(merchantCheckouts).set({
    itemsJson: canonicalJson(items),
    subtotalCents,
    totalCents: subtotalCents + merchant.shippingCents,
    updatedAt: isoNow(),
  }).where(eq(merchantCheckouts.id, args.checkoutId)).returning();
  return presentMerchantCheckout(updated);
}

export async function cancelMerchantCheckout(merchantId: string, checkoutId: string) {
  const existing = await getMerchantCheckout(merchantId, checkoutId);
  if (existing.status === "completed") throw new AcpError("checkout_not_mutable", "Completed checkout cannot be cancelled");
  const [updated] = await getDb().update(merchantCheckouts).set({
    status: "cancelled",
    updatedAt: isoNow(),
  }).where(eq(merchantCheckouts.id, checkoutId)).returning();
  return presentMerchantCheckout(updated);
}

export async function completeMerchantCheckout(args: {
  merchantId: string;
  checkoutId: string;
  sharedPaymentToken: string;
}) {
  const checkout = await getMerchantCheckout(args.merchantId, args.checkoutId);
  if (checkout.status === "completed") return checkout;
  if (checkout.status !== "ready_for_payment") throw new AcpError("checkout_not_payable", `Checkout is ${checkout.status}`);
  const env = runtimeEnv();
  if (env.STRIPE_AGENTIC_COMMERCE_ENABLED !== "true") {
    throw new AcpError("agentic_commerce_not_enabled", "Stripe Agentic Commerce capability is not enabled for this account");
  }
  if (!env.STRIPE_SECRET_KEY) throw new AcpError("stripe_not_configured", "Stripe credentials are not configured");
  if (!args.sharedPaymentToken?.startsWith("spt_")) {
    throw new AcpError("shared_payment_token_invalid", "A Stripe Shared Payment Token is required");
  }

  const params = new URLSearchParams({
    amount: String(checkout.totalCents),
    currency: checkout.currency,
    payment_method: args.sharedPaymentToken,
    confirm: "true",
    "metadata[kraya_merchant_checkout_id]": checkout.id,
    "metadata[kraya_merchant_id]": checkout.merchantId,
  });
  if (checkout.missionId) params.set("metadata[kraya_mission_id]", checkout.missionId);
  const response = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `kraya-acp-${checkout.id}`,
    },
    body: params,
  });
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok || typeof body.id !== "string") {
    throw new AcpError("stripe_payment_failed", `Stripe returned HTTP ${response.status}`);
  }
  const tokenCommitment = await sha256(args.sharedPaymentToken);
  const [updated] = await getDb().update(merchantCheckouts).set({
    status: body.status === "succeeded" ? "completed" : String(body.status ?? "processing"),
    paymentTokenRef: tokenCommitment,
    externalPaymentId: body.id,
    updatedAt: isoNow(),
  }).where(eq(merchantCheckouts.id, checkout.id)).returning();
  return presentMerchantCheckout(updated);
}
