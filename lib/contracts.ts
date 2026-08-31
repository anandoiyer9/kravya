export type Mandate = {
  title: string;
  budgetCents: number;
  currency: "usd";
  requiredCategories: Array<"desk" | "chair" | "task_lamp" | "rug">;
  deskMaxWidthInches: number;
  chairRequiresLumbarSupport: boolean;
  preferredColors: string[];
  prohibitedTerms: string[];
  deliveryDeadline: string;
  allowSubstitutions: boolean;
  materialChangeThresholdCents: number;
};

export type CatalogProduct = {
  id: string;
  merchantId: string;
  merchantName: string;
  sku: string;
  name: string;
  description: string;
  category: "desk" | "chair" | "task_lamp" | "rug";
  color: string;
  colorHex: string;
  material: string;
  widthInches: number | null;
  seatDepthInches: number | null;
  lumbarSupport: boolean;
  subscriptionRequired: boolean;
  deliveryDays: number;
  priceCents: number;
  currency: "usd";
  inventory: number;
  catalogVersion: string;
  metadata: Record<string, unknown>;
};

export type BasketItem = CatalogProduct & {
  quantity: number;
  offerId: string;
  snapshotHash: string;
  rationale: string;
};

export type PolicyFinding = {
  code: string;
  status: "pass" | "fail" | "warn";
  message: string;
  evidenceRefs: string[];
};

export type Basket = {
  id: string;
  missionId: string;
  version: number;
  items: BasketItem[];
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  currency: "usd";
  policy: {
    decision: "eligible" | "blocked";
    findings: PolicyFinding[];
  };
  basketHash: string;
};

export type RuntimeStatus = {
  database: "ready" | "unavailable";
  openai: "configured" | "not_configured";
  stripe: "configured" | "not_configured";
  stripeWebhook: "configured" | "not_configured";
  agenticCommerce: "entitled" | "not_enabled";
  weilliptic: "configured" | "not_configured";
  model: string;
};

export const DEFAULT_INTENT =
  "Build me a complete home office under $1,500. The desk must fit a 60-inch wall, the chair needs real lumbar support, use warm terracotta accents, avoid subscriptions, and deliver everything within 10 days.";

export function defaultHomeOfficeMandate(now = new Date()): Mandate {
  const deadline = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
  return {
    title: "A warm, focused home office",
    budgetCents: 150_000,
    currency: "usd",
    requiredCategories: ["desk", "chair", "task_lamp", "rug"],
    deskMaxWidthInches: 60,
    chairRequiresLumbarSupport: true,
    preferredColors: ["terracotta", "orange", "warm walnut", "clay"],
    prohibitedTerms: ["subscription", "nonrefundable", "used"],
    deliveryDeadline: deadline.toISOString(),
    allowSubstitutions: false,
    materialChangeThresholdCents: 500,
  };
}

export function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

export function money(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}
