import type {
  BasketItem,
  CatalogProduct,
  Mandate,
  PolicyFinding,
} from "./contracts";

function daysUntil(iso: string, now = new Date()): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - now.getTime()) / 86_400_000));
}

function colorScore(product: CatalogProduct, mandate: Mandate): number {
  const haystack = `${product.name} ${product.description} ${product.color} ${JSON.stringify(product.metadata)}`.toLowerCase();
  return mandate.preferredColors.some((color) => haystack.includes(color.toLowerCase()))
    ? 8_000
    : 0;
}

export function chooseBasketItems(
  mandate: Mandate,
  offered: Array<CatalogProduct & { offerId: string; snapshotHash: string }>,
): BasketItem[] {
  const deliveryWindow = daysUntil(mandate.deliveryDeadline);

  return mandate.requiredCategories.map((category) => {
    const candidates = offered
      .filter((product) => product.category === category)
      .filter((product) => product.inventory > 0)
      .filter((product) => product.deliveryDays <= deliveryWindow)
      .filter((product) => !product.subscriptionRequired)
      .filter(
        (product) =>
          category !== "desk" ||
          product.widthInches === null ||
          product.widthInches <= mandate.deskMaxWidthInches,
      )
      .filter(
        (product) =>
          category !== "chair" ||
          !mandate.chairRequiresLumbarSupport ||
          product.lumbarSupport,
      )
      .sort((a, b) => {
        const scoreA = colorScore(a, mandate) - a.priceCents;
        const scoreB = colorScore(b, mandate) - b.priceCents;
        return scoreB - scoreA || a.id.localeCompare(b.id);
      });

    const selected = candidates[0];
    if (!selected) throw new Error(`no_eligible_offer:${category}`);
    const colorMatched = colorScore(selected, mandate) > 0;
    return {
      ...selected,
      quantity: 1,
      rationale: colorMatched
        ? `Best eligible ${category.replace("_", " ")} with a preferred warm-tone match.`
        : `Lowest-priced eligible ${category.replace("_", " ")} satisfying the mandate.`,
    };
  });
}

export function evaluatePolicy(args: {
  mandate: Mandate;
  items: BasketItem[];
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
}): { decision: "eligible" | "blocked"; findings: PolicyFinding[] } {
  const total = args.subtotalCents + args.shippingCents + args.taxCents;
  const categories = new Set(args.items.map((item) => item.category));
  const missing = args.mandate.requiredCategories.filter((category) => !categories.has(category));
  const findings: PolicyFinding[] = [
    {
      code: "BUDGET_ALL_IN",
      status: total <= args.mandate.budgetCents ? "pass" : "fail",
      message: `All-in total is ${total <= args.mandate.budgetCents ? "within" : "above"} the authorized budget.`,
      evidenceRefs: args.items.map((item) => item.offerId),
    },
    {
      code: "REQUIRED_CATEGORIES",
      status: missing.length === 0 ? "pass" : "fail",
      message: missing.length === 0 ? "Every required category is represented." : `Missing: ${missing.join(", ")}`,
      evidenceRefs: args.items.map((item) => item.id),
    },
    {
      code: "DESK_DIMENSION",
      status: args.items.some(
        (item) =>
          item.category === "desk" &&
          item.widthInches !== null &&
          item.widthInches > args.mandate.deskMaxWidthInches,
      )
        ? "fail"
        : "pass",
      message: `Desk width does not exceed ${args.mandate.deskMaxWidthInches} inches.`,
      evidenceRefs: args.items.filter((item) => item.category === "desk").map((item) => item.offerId),
    },
    {
      code: "CHAIR_LUMBAR",
      status: args.items.some(
        (item) => item.category === "chair" && !item.lumbarSupport,
      )
        ? "fail"
        : "pass",
      message: "Selected chair has explicit adjustable lumbar support.",
      evidenceRefs: args.items.filter((item) => item.category === "chair").map((item) => item.offerId),
    },
    {
      code: "NO_SUBSCRIPTIONS",
      status: args.items.some((item) => item.subscriptionRequired) ? "fail" : "pass",
      message: "No selected product requires a subscription.",
      evidenceRefs: args.items.map((item) => item.offerId),
    },
    {
      code: "DELIVERY_WINDOW",
      status: args.items.some(
        (item) => item.deliveryDays > daysUntil(args.mandate.deliveryDeadline),
      )
        ? "fail"
        : "pass",
      message: "Every merchant offer fits the requested delivery window.",
      evidenceRefs: args.items.map((item) => item.offerId),
    },
    {
      code: "COLOR_AMBIGUITY",
      status: args.items.some(
        (item) => item.category === "rug" && item.color.includes("-"),
      )
        ? "warn"
        : "pass",
      message: args.items.some((item) => item.category === "rug" && item.color.includes("-"))
        ? "The rug uses a compound color label; retain exact catalog attributes for approval and disputes."
        : "No compound catalog color labels detected.",
      evidenceRefs: args.items.filter((item) => item.category === "rug").map((item) => item.offerId),
    },
  ];

  return {
    decision: findings.some((finding) => finding.status === "fail")
      ? "blocked"
      : "eligible",
    findings,
  };
}

export function calculateMoney(
  items: BasketItem[],
  merchantShipping: Record<string, number>,
) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + item.priceCents * item.quantity,
    0,
  );
  const shippingCents = [...new Set(items.map((item) => item.merchantId))].reduce(
    (sum, merchantId) => sum + (merchantShipping[merchantId] ?? 0),
    0,
  );
  const taxCents = Math.round(subtotalCents * 0.0825);
  return {
    subtotalCents,
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
  };
}
