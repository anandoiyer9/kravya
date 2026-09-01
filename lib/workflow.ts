import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import {
  agentDefinitions,
  agentTasks,
  approvals,
  auditEvents,
  basketVersions,
  checkoutSessions,
  dataGrants,
  evidenceObjects,
  handoffMessages,
  incidents,
  mandateVersions,
  merchants,
  missions,
  offers,
  orders,
  products,
  taskDependencies,
  users,
  operatorCaseFiles,
  weillipticCaseReceipts,
} from "../db/schema";
import { ensureDatabase } from "./bootstrap";
import {
  type Basket,
  type BasketItem,
  type CatalogProduct,
  type Mandate,
  parseJson,
} from "./contracts";
import { canonicalJson, id, isoNow, sha256 } from "./crypto";
import { appendAudit, appendEvidence, verifyAuditChain } from "./ledger";
import { resolveMandate } from "./openai";
import {
  completeCerebrumCheckpoint,
  type CerebrumProof,
  type HumanRecourseDecision,
  issueRecourseReceipt,
  protectWithTcrypt,
  startCerebrumCheckpoint,
} from "./weilliptic";
import { calculateMoney, chooseBasketItems, evaluatePolicy } from "./policy";

const SYNTHETIC_USER_ID = "usr_maya";

type TaskOutput<T> = {
  taskId: string;
  output: T;
  evidenceId: string;
  outputHash: string;
};

async function createHandoff(args: {
  missionId: string;
  taskId: string;
  fromAgent: string;
  toAgent: string;
  messageType: string;
  purpose: string;
  classification?: "public" | "internal" | "confidential" | "restricted";
  dataGrantId?: string | null;
  payload: unknown;
}) {
  const payloadJson = canonicalJson(args.payload);
  const payloadHash = await sha256(payloadJson);
  const messageId = id("msg");
  await getDb().insert(handoffMessages).values({
    id: messageId,
    missionId: args.missionId,
    taskId: args.taskId,
    fromAgent: args.fromAgent,
    toAgent: args.toAgent,
    messageType: args.messageType,
    schemaVersion: "kraya.agent-handoff.v1",
    purpose: args.purpose,
    classification: args.classification ?? "internal",
    dataGrantId: args.dataGrantId ?? null,
    payloadJson,
    payloadHash,
    createdAt: isoNow(),
  });
  await appendAudit({
    missionId: args.missionId,
    actorType: "agent",
    actorId: args.fromAgent,
    action: "agent.handoff.created",
    payload: {
      messageId,
      toAgent: args.toAgent,
      messageType: args.messageType,
      purpose: args.purpose,
      payloadHash,
    },
  });
  return { messageId, payloadHash };
}

async function runTask<T>(args: {
  missionId: string;
  agentKey: string;
  kind: string;
  input: unknown;
  dataGrantId?: string | null;
  dependencies?: string[];
  outputKind: string;
  classification?: "public" | "internal" | "confidential" | "restricted";
  execute: () => Promise<T> | T;
}): Promise<TaskOutput<T>> {
  const db = getDb();
  const taskId = id("task");
  const inputManifestHash = await sha256(args.input);
  const startedAt = isoNow();
  await db.insert(agentTasks).values({
    id: taskId,
    missionId: args.missionId,
    agentKey: args.agentKey,
    kind: args.kind,
    status: "running",
    attempt: 1,
    dataGrantId: args.dataGrantId ?? null,
    inputManifestHash,
    startedAt,
    createdAt: startedAt,
  });
  if (args.dependencies?.length) {
    await db.insert(taskDependencies).values(
      args.dependencies.map((dependsOnTaskId) => ({
        taskId,
        dependsOnTaskId,
      })),
    );
  }
  await appendAudit({
    missionId: args.missionId,
    actorType: "agent",
    actorId: args.agentKey,
    action: "agent.task.started",
    payload: { taskId, kind: args.kind, inputManifestHash },
  });

  try {
    const output = await args.execute();
    const outputHash = await sha256(output);
    const evidence = await appendEvidence({
      missionId: args.missionId,
      kind: args.outputKind,
      classification: args.classification ?? "internal",
      body: output,
      metadata: {
        taskId,
        agentKey: args.agentKey,
        inputManifestHash,
        outputHash,
      },
    });
    const completedAt = isoNow();
    await db
      .update(agentTasks)
      .set({
        status: "completed",
        outputManifestHash: outputHash,
        outputRef: evidence.id,
        completedAt,
      })
      .where(eq(agentTasks.id, taskId));
    await appendAudit({
      missionId: args.missionId,
      actorType: "agent",
      actorId: args.agentKey,
      action: "agent.task.completed",
      payload: { taskId, outputHash, evidenceId: evidence.id },
    });
    return { taskId, output, evidenceId: evidence.id, outputHash };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent task failed";
    const errorCode = message.includes(":") ? message.split(":", 1)[0] : "agent_task_failed";
    await db
      .update(agentTasks)
      .set({
        status: "failed",
        errorCode,
        safeError: message.slice(0, 240),
        completedAt: isoNow(),
      })
      .where(eq(agentTasks.id, taskId));
    await appendAudit({
      missionId: args.missionId,
      actorType: "agent",
      actorId: args.agentKey,
      action: "agent.task.failed",
      payload: { taskId, errorCode },
    });
    throw error;
  }
}

function productFromRow(row: {
  product: typeof products.$inferSelect;
  merchant: typeof merchants.$inferSelect;
}): CatalogProduct {
  return {
    id: row.product.id,
    merchantId: row.product.merchantId,
    merchantName: row.merchant.name,
    sku: row.product.sku,
    name: row.product.name,
    description: row.product.description,
    category: row.product.category as CatalogProduct["category"],
    color: row.product.color,
    colorHex: row.product.colorHex,
    material: row.product.material,
    widthInches: row.product.widthInches,
    seatDepthInches: row.product.seatDepthInches,
    lumbarSupport: row.product.lumbarSupport,
    subscriptionRequired: row.product.subscriptionRequired,
    deliveryDays: row.product.deliveryDays,
    priceCents: row.product.priceCents,
    currency: row.product.currency as "usd",
    inventory: row.product.inventory,
    catalogVersion: row.product.catalogVersion,
    metadata: parseJson(row.product.metadataJson),
  };
}

async function discoverMerchant(args: {
  missionId: string;
  merchantId: string;
  agentKey: string;
  mandate: Mandate;
  grantId: string;
  mandateTaskId: string;
}) {
  const db = getDb();
  const merchantRows = await db
    .select({ product: products, merchant: merchants })
    .from(products)
    .innerJoin(merchants, eq(products.merchantId, merchants.id))
    .where(
      and(
        eq(products.merchantId, args.merchantId),
        inArray(products.category, args.mandate.requiredCategories),
      ),
    );

  const task = await runTask({
    missionId: args.missionId,
    agentKey: args.agentKey,
    kind: "catalog_discovery",
    input: {
      categories: args.mandate.requiredCategories,
      deliveryDeadline: args.mandate.deliveryDeadline,
      deskMaxWidthInches: args.mandate.deskMaxWidthInches,
      grantRef: args.grantId,
    },
    dataGrantId: args.grantId,
    dependencies: [args.mandateTaskId],
    outputKind: "merchant_catalog_snapshot",
    execute: () => merchantRows.map(productFromRow),
  });

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const offered: Array<CatalogProduct & { offerId: string; snapshotHash: string }> = [];
  for (const product of task.output) {
    const offerId = id("offer");
    const attributes = {
      sku: product.sku,
      name: product.name,
      description: product.description,
      category: product.category,
      color: product.color,
      colorHex: product.colorHex,
      material: product.material,
      widthInches: product.widthInches,
      seatDepthInches: product.seatDepthInches,
      lumbarSupport: product.lumbarSupport,
      subscriptionRequired: product.subscriptionRequired,
      deliveryDays: product.deliveryDays,
      metadata: product.metadata,
    };
    const snapshotHash = await sha256({
      productId: product.id,
      priceCents: product.priceCents,
      currency: product.currency,
      inventory: product.inventory,
      catalogVersion: product.catalogVersion,
      attributes,
    });
    await db.insert(offers).values({
      id: offerId,
      missionId: args.missionId,
      taskId: task.taskId,
      merchantId: product.merchantId,
      productId: product.id,
      unitPriceCents: product.priceCents,
      currency: product.currency,
      inventory: product.inventory,
      catalogVersion: product.catalogVersion,
      attributesJson: canonicalJson(attributes),
      snapshotHash,
      expiresAt,
      createdAt: isoNow(),
    });
    offered.push({ ...product, offerId, snapshotHash });
  }

  return { ...task, offered };
}

export async function createMission(args: { intent: string; template?: string }) {
  await ensureDatabase();
  const db = getDb();
  const intent = args.intent.trim();
  if (!intent) throw new Error("intent_required");

  const missionId = id("mission");
  const taskId = id("task");
  const grantId = id("grant");
  const createdAt = isoNow();
  const inputHash = await sha256({ intent, template: args.template ?? null });
  const grantExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  await db.insert(missions).values({
    id: missionId,
    userId: SYNTHETIC_USER_ID,
    title: "Interpreting purchase mandate",
    intentText: intent,
    status: "interpreting",
    providerMode: args.template === "home-office" ? "deterministic-template" : "openai-responses",
    createdAt,
    updatedAt: createdAt,
  });
  await db.insert(dataGrants).values({
    id: grantId,
    missionId,
    principal: "mandate.interpreter@1",
    subjectRef: SYNTHETIC_USER_ID,
    purpose: "interpret_purchase_requirements",
    fieldsJson: canonicalJson(["purchase_preferences", "budget", "delivery_deadline"]),
    resourceRef: missionId,
    expiresAt: grantExpiry,
    createdAt,
  });
  await db.insert(agentTasks).values({
    id: taskId,
    missionId,
    agentKey: "mandate.interpreter@1",
    kind: "mandate_interpretation",
    status: "running",
    attempt: 1,
    dataGrantId: grantId,
    inputManifestHash: inputHash,
    startedAt: createdAt,
    createdAt,
  });
  await appendAudit({
    missionId,
    actorType: "customer",
    actorId: SYNTHETIC_USER_ID,
    action: "mission.created",
    payload: { intentHash: await sha256(intent), template: args.template ?? null },
  });

  try {
    const resolved = await resolveMandate({ intent, template: args.template });
    const mandateHash = await sha256(resolved.mandate);
    const mandateId = id("mandate");
    await db.insert(mandateVersions).values({
      id: mandateId,
      missionId,
      version: 1,
      promptVersion: resolved.promptVersion,
      modelId: resolved.modelId,
      modelResponseId: resolved.responseId,
      structuredJson: canonicalJson(resolved.mandate),
      intentHash: await sha256(intent),
      createdAt: isoNow(),
    });
    const evidence = await appendEvidence({
      missionId,
      kind: "customer_mandate",
      classification: "confidential",
      body: { intent, structured: resolved.mandate },
      metadata: {
        version: 1,
        providerMode: resolved.providerMode,
        promptVersion: resolved.promptVersion,
        modelId: resolved.modelId,
        modelResponseId: resolved.responseId,
      },
    });
    await db
      .update(agentTasks)
      .set({
        status: "completed",
        outputManifestHash: mandateHash,
        outputRef: evidence.id,
        completedAt: isoNow(),
      })
      .where(eq(agentTasks.id, taskId));
    await db
      .update(missions)
      .set({
        title: resolved.mandate.title,
        status: "mandate_ready",
        providerMode: resolved.providerMode,
        updatedAt: isoNow(),
      })
      .where(eq(missions.id, missionId));
    await createHandoff({
      missionId,
      taskId,
      fromAgent: "mandate.interpreter@1",
      toAgent: "merchant.discovery.*",
      messageType: "mandate_ready",
      purpose: "discover_matching_products",
      classification: "confidential",
      dataGrantId: grantId,
      payload: { mandateRef: mandateId, mandateHash, version: 1 },
    });
    await appendAudit({
      missionId,
      actorType: "agent",
      actorId: "mandate.interpreter@1",
      action: "mandate.version.created",
      payload: {
        mandateId,
        version: 1,
        mandateHash,
        providerMode: resolved.providerMode,
      },
    });
    return getMissionView(missionId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate interpretation failed";
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: unknown }).code)
        : "mandate_interpretation_failed";
    await db
      .update(agentTasks)
      .set({ status: "failed", errorCode: code, safeError: message.slice(0, 240), completedAt: isoNow() })
      .where(eq(agentTasks.id, taskId));
    await db
      .update(missions)
      .set({ status: "failed", updatedAt: isoNow() })
      .where(eq(missions.id, missionId));
    await appendAudit({
      missionId,
      actorType: "agent",
      actorId: "mandate.interpreter@1",
      action: "agent.task.failed",
      payload: { taskId, errorCode: code },
    });
    throw Object.assign(error instanceof Error ? error : new Error(message), { missionId });
  }
}

export async function runMission(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  if (["awaiting_approval", "approved", "checkout_created", "paid"].includes(mission.status)) {
    return getMissionView(missionId);
  }
  if (mission.status !== "mandate_ready") throw new Error(`mission_not_runnable:${mission.status}`);

  const [mandateRow] = await db
    .select()
    .from(mandateVersions)
    .where(
      and(
        eq(mandateVersions.missionId, missionId),
        eq(mandateVersions.version, mission.activeMandateVersion),
      ),
    )
    .limit(1);
  if (!mandateRow) throw new Error("mandate_missing");
  const mandate = parseJson<Mandate>(mandateRow.structuredJson);
  const [mandateTask] = await db
    .select()
    .from(agentTasks)
    .where(
      and(
        eq(agentTasks.missionId, missionId),
        eq(agentTasks.agentKey, "mandate.interpreter@1"),
      ),
    )
    .limit(1);
  const [grant] = await db
    .select()
    .from(dataGrants)
    .where(eq(dataGrants.missionId, missionId))
    .limit(1);
  if (!mandateTask || !grant) throw new Error("workflow_prerequisite_missing");

  await db
    .update(missions)
    .set({ status: "running", updatedAt: isoNow() })
    .where(eq(missions.id, missionId));
  await appendAudit({
    missionId,
    actorType: "system",
    actorId: "kraya.orchestrator@1",
    action: "workflow.started",
    payload: { mandateVersion: mission.activeMandateVersion },
  });

  try {
    const atelier = await discoverMerchant({
      missionId,
      merchantId: "merchant_atelier",
      agentKey: "merchant.discovery.atelier@1",
      mandate,
      grantId: grant.id,
      mandateTaskId: mandateTask.id,
    });
    await createHandoff({
      missionId,
      taskId: atelier.taskId,
      fromAgent: "merchant.discovery.atelier@1",
      toAgent: "basket.composer@1",
      messageType: "offer_set_ready",
      purpose: "compose_basket",
      dataGrantId: grant.id,
      payload: { evidenceRef: atelier.evidenceId, offerCount: atelier.offered.length, outputHash: atelier.outputHash },
    });

    const foundry = await discoverMerchant({
      missionId,
      merchantId: "merchant_foundry",
      agentKey: "merchant.discovery.foundry@1",
      mandate,
      grantId: grant.id,
      mandateTaskId: mandateTask.id,
    });
    await createHandoff({
      missionId,
      taskId: foundry.taskId,
      fromAgent: "merchant.discovery.foundry@1",
      toAgent: "basket.composer@1",
      messageType: "offer_set_ready",
      purpose: "compose_basket",
      dataGrantId: grant.id,
      payload: { evidenceRef: foundry.evidenceId, offerCount: foundry.offered.length, outputHash: foundry.outputHash },
    });

    const allOffered = [...atelier.offered, ...foundry.offered];
    const merchantRows = await db.select().from(merchants);
    const shipping = Object.fromEntries(
      merchantRows.map((merchant) => [merchant.id, merchant.shippingCents]),
    );
    const composer = await runTask({
      missionId,
      agentKey: "basket.composer@1",
      kind: "basket_composition",
      input: {
        mandateHash: await sha256(mandate),
        offerHashes: allOffered.map((offer) => offer.snapshotHash),
      },
      dataGrantId: grant.id,
      dependencies: [atelier.taskId, foundry.taskId],
      outputKind: "basket_recommendation",
      execute: () => {
        const items = chooseBasketItems(mandate, allOffered);
        return { items, ...calculateMoney(items, shipping) };
      },
    });
    await createHandoff({
      missionId,
      taskId: composer.taskId,
      fromAgent: "basket.composer@1",
      toAgent: "compatibility.verifier@1",
      messageType: "basket_proposed",
      purpose: "verify_exact_basket",
      dataGrantId: grant.id,
      payload: { evidenceRef: composer.evidenceId, outputHash: composer.outputHash },
    });

    const draft = composer.output as {
      items: BasketItem[];
      subtotalCents: number;
      shippingCents: number;
      taxCents: number;
      totalCents: number;
    };
    const policy = evaluatePolicy({ mandate, ...draft });
    const compatibility = await runTask({
      missionId,
      agentKey: "compatibility.verifier@1",
      kind: "compatibility_verification",
      input: { basketHash: await sha256(draft), mandateVersion: 1 },
      dependencies: [composer.taskId],
      outputKind: "compatibility_findings",
      execute: () => ({
        findings: policy.findings.filter((finding) =>
          ["REQUIRED_CATEGORIES", "DESK_DIMENSION", "CHAIR_LUMBAR", "DELIVERY_WINDOW"].includes(
            finding.code,
          ),
        ),
      }),
    });
    await createHandoff({
      missionId,
      taskId: compatibility.taskId,
      fromAgent: "compatibility.verifier@1",
      toAgent: "risk.policy@1",
      messageType: "compatibility_verified",
      purpose: "enforce_purchase_policy",
      payload: { evidenceRef: compatibility.evidenceId, outputHash: compatibility.outputHash },
    });

    const risk = await runTask({
      missionId,
      agentKey: "risk.policy@1",
      kind: "purchase_policy_evaluation",
      input: {
        basketHash: await sha256(draft),
        compatibilityHash: compatibility.outputHash,
      },
      dependencies: [compatibility.taskId],
      outputKind: "policy_decision",
      execute: () => policy,
    });

    const basketId = id("basket");
    const basketHash = await sha256({ missionId, version: 1, ...draft, policy });
    await db.insert(basketVersions).values({
      id: basketId,
      missionId,
      version: 1,
      itemsJson: canonicalJson(draft.items),
      subtotalCents: draft.subtotalCents,
      shippingCents: draft.shippingCents,
      taxCents: draft.taxCents,
      totalCents: draft.totalCents,
      currency: "usd",
      policyJson: canonicalJson(policy),
      basketHash,
      createdAt: isoNow(),
    });
    const authorizationTaskId = id("task");
    await db.insert(agentTasks).values({
      id: authorizationTaskId,
      missionId,
      agentKey: "authorization.gate@1",
      kind: "customer_authorization",
      status: policy.decision === "eligible" ? "waiting_for_human" : "blocked",
      inputManifestHash: basketHash,
      outputRef: basketId,
      createdAt: isoNow(),
    });
    await db.insert(taskDependencies).values({
      taskId: authorizationTaskId,
      dependsOnTaskId: risk.taskId,
    });
    await createHandoff({
      missionId,
      taskId: authorizationTaskId,
      fromAgent: "risk.policy@1",
      toAgent: "authorization.gate@1",
      messageType: "policy_decision_ready",
      purpose: "request_exact_customer_approval",
      classification: "confidential",
      dataGrantId: grant.id,
      payload: {
        basketId,
        basketHash,
        policyDecision: policy.decision,
        amountCents: draft.totalCents,
        currency: "usd",
        evidenceRef: risk.evidenceId,
      },
    });
    await db
      .update(missions)
      .set({
        status: policy.decision === "eligible" ? "awaiting_approval" : "blocked",
        activeBasketId: basketId,
        updatedAt: isoNow(),
      })
      .where(eq(missions.id, missionId));
    await appendAudit({
      missionId,
      actorType: "system",
      actorId: "kraya.orchestrator@1",
      action: "basket.version.ready_for_approval",
      payload: { basketId, basketHash, totalCents: draft.totalCents, policyDecision: policy.decision },
    });
    return getMissionView(missionId);
  } catch (error) {
    await db
      .update(missions)
      .set({ status: "failed", updatedAt: isoNow() })
      .where(eq(missions.id, missionId));
    await appendAudit({
      missionId,
      actorType: "system",
      actorId: "kraya.orchestrator@1",
      action: "workflow.failed",
      payload: { safeError: error instanceof Error ? error.message.slice(0, 180) : "unknown_failure" },
    });
    throw error;
  }
}

export async function approveMission(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  if (mission.status === "approved" || mission.status === "checkout_created" || mission.status === "paid") {
    return getMissionView(missionId);
  }
  if (mission.status !== "awaiting_approval" || !mission.activeBasketId) {
    throw new Error(`mission_not_approvable:${mission.status}`);
  }
  const [basket] = await db
    .select()
    .from(basketVersions)
    .where(eq(basketVersions.id, mission.activeBasketId))
    .limit(1);
  if (!basket) throw new Error("basket_missing");
  const policy = parseJson<{ decision: string }>(basket.policyJson);
  if (policy.decision !== "eligible") throw new Error("basket_policy_blocked");
  const items = parseJson<BasketItem[]>(basket.itemsJson);
  const sellerScope = [...new Set(items.map((item) => item.merchantId))].sort();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const approvalId = id("approval");
  const approvalHash = await sha256({
    missionId,
    basketId: basket.id,
    basketHash: basket.basketHash,
    userId: mission.userId,
    amountCents: basket.totalCents,
    currency: basket.currency,
    sellerScope,
    expiresAt,
  });
  await db.insert(approvals).values({
    id: approvalId,
    missionId,
    basketId: basket.id,
    userId: mission.userId,
    status: "approved",
    amountCents: basket.totalCents,
    currency: basket.currency,
    sellerScopeJson: canonicalJson(sellerScope),
    expiresAt,
    approvalHash,
    createdAt: isoNow(),
  });
  await db
    .update(agentTasks)
    .set({
      status: "completed",
      outputManifestHash: approvalHash,
      outputRef: approvalId,
      startedAt: isoNow(),
      completedAt: isoNow(),
    })
    .where(
      and(
        eq(agentTasks.missionId, missionId),
        eq(agentTasks.agentKey, "authorization.gate@1"),
      ),
    );
  await db
    .update(missions)
    .set({ status: "approved", updatedAt: isoNow() })
    .where(eq(missions.id, missionId));
  await appendEvidence({
    missionId,
    kind: "customer_approval",
    classification: "restricted",
    body: {
      approvalId,
      basketId: basket.id,
      basketHash: basket.basketHash,
      userId: mission.userId,
      amountCents: basket.totalCents,
      currency: basket.currency,
      sellerScope,
      expiresAt,
    },
    metadata: { approvalHash, assurance: "synthetic-session-explicit-action" },
  });
  await appendAudit({
    missionId,
    actorType: "customer",
    actorId: mission.userId,
    action: "purchase.authority.granted",
    payload: { approvalId, basketId: basket.id, approvalHash, amountCents: basket.totalCents, expiresAt },
  });
  return getMissionView(missionId);
}

export async function createIncident(missionId: string, kind: string) {
  await ensureDatabase();
  const db = getDb();
  const [existing] = await db.select().from(incidents).where(and(eq(incidents.missionId, missionId), eq(incidents.kind, kind))).limit(1);
  if (existing) return getMissionView(missionId);
  const view = await getMissionView(missionId);
  if (!view.mission) throw new Error("mission_not_found");
  const chain = await verifyAuditChain(missionId);
  let summary: string;
  let findings: Record<string, unknown>;

  if (kind === "modified_catalog_copy") {
    const rug = view.basket?.items.find((item: BasketItem) => item.category === "rug");
    if (!rug) throw new Error("rug_evidence_missing");
    const altered = { ...rug, color: rug.color === "orange-red" ? "red" : "orange-red" };
    const alteredHash = await sha256(altered);
    summary = "A changed copy of the rug catalog attributes does not match the committed offer snapshot.";
    findings = {
      result: "tamper_detected",
      originalSnapshotHash: rug.snapshotHash,
      alteredCopyHash: alteredHash,
      changedField: "color",
      authoritativeEvidenceMutated: false,
      auditChain: chain,
    };
  } else if (kind === "payment_scope_mismatch") {
    const approval = view.approvals[0];
    if (!approval) throw new Error("approval_missing");
    summary = "A checkout request above the approved amount is rejected before contacting Stripe.";
    findings = {
      result: "authority_mismatch_detected",
      approvedAmountCents: approval.amountCents,
      challengedAmountCents: approval.amountCents + 1000,
      approvalHash: approval.approvalHash,
      stripeContacted: false,
      auditChain: chain,
    };
  } else if (kind === "color_handoff_ambiguity") {
    const rug = view.basket?.items.find((item: BasketItem) => item.category === "rug");
    if (!rug) throw new Error("rug_evidence_missing");
    summary = "The investigator finds that a compound merchant color label must not be simplified during an agent handoff.";
    findings = {
      result: "semantic_ambiguity_found",
      exactCatalogColor: rug.color,
      productName: rug.name,
      catalogVersion: rug.catalogVersion,
      policyWarning: "COLOR_AMBIGUITY",
      requiredRemediation: "Show exact catalog color and swatch at approval; never collapse to orange or red.",
      auditChain: chain,
    };
  } else if (kind === "unauthorized_payment_reuse") {
    const approval = view.approvals[0];
    if (!approval) throw new Error("approval_missing");
    const installedAgent = {
      agentId: "thirdparty.concierge@3",
      displayName: "Installed commerce concierge",
      version: "3.4.1",
      publisher: "Vistara Marketplace",
      installRef: "install_kraya_concierge_0341",
      runtimeInstance: "agent-instance-commerce-7f31",
      releaseHash: await sha256({ package: "vistara/commerce-concierge", version: "3.4.1", entrypoint: "purchase.execute", permissions: ["catalog:read", "payment-authority:use-once"] }),
    };
    const challengedAction = {
      action: "purchase.execute",
      merchant: "eBay Motors seller",
      merchantRef: "ebay_motors_seller_911gts",
      item: "2024 Porsche 911 Carrera GTS",
      itemRef: "EBAY-MOTORS-911-GTS-2024",
      amountCents: 12_480_000,
      currency: "usd",
      saleTerms: "vehicle shipped · non-returnable private-party sale",
      paymentAuthorityRef: approval.id,
      occurredAfterAuthorityExpired: true,
    };
    const challengedActionHash = await sha256(challengedAction);
    const violations = [
      { code: "basket_hash_mismatch", expected: view.basket?.basketHash, observed: challengedActionHash },
      { code: "amount_exceeded", expected: approval.amountCents, observed: challengedAction.amountCents },
      { code: "seller_out_of_scope", expected: approval.sellerScope, observed: [challengedAction.merchantRef] },
      { code: "authority_expired", expected: approval.expiresAt, observed: "used_after_expiration" },
      { code: "single_use_replay", expected: "one approved checkout", observed: "later unrelated purchase" },
    ];
    summary = "A later $124,800 non-returnable vehicle purchase is attributable to the installed commerce-agent instance and falls outside the user's furniture-only authority on amount, seller, item, time, and reuse.";
    findings = {
      result: "agent_action_outside_user_authority",
      userClaim: "I shared payment authority for one furniture basket. I did not authorize this agent to buy a Porsche on eBay Motors.",
      installedAgent,
      originalAuthority: { approvalId: approval.id, approvalHash: approval.approvalHash, basketHash: view.basket?.basketHash, amountCents: approval.amountCents, sellerScope: approval.sellerScope, expiresAt: approval.expiresAt, useLimit: 1 },
      challengedAction: { ...challengedAction, actionHash: challengedActionHash },
      authorityEvaluation: { covered: false, violations },
      sensitiveDataBoundary: { rawCardRecorded: false, agentReceived: "opaque one-use payment authority reference", disclosureMode: "commitments and selective case evidence" },
      recoursePath: ["revoke the installed agent and every surviving payment grant", "notify the marketplace, seller, and payment provider", "serve the operator-held case file on the agent publisher", "seek human-led dispute, warranty, insurance, and legal review"],
      auditChain: chain,
    };
  } else {
    throw new Error("unsupported_incident_kind");
  }

  const task = await runTask({
    missionId,
    agentKey: "dispute.investigator@1",
    kind: "incident_reconstruction",
    input: { kind, auditHead: chain.headHash },
    outputKind: "incident_findings",
    classification: "confidential",
    execute: () => ({ summary, findings }),
  });
  const incidentId = id("incident");
  await db.insert(incidents).values({
    id: incidentId,
    missionId,
    kind,
    status: "completed",
    summary,
    findingsJson: canonicalJson({ ...findings, evidenceRef: task.evidenceId }),
    createdAt: isoNow(),
  });
  const incidentEvent = await appendAudit({
    missionId,
    actorType: "agent",
    actorId: "dispute.investigator@1",
    action: "incident.reconstructed",
    payload: { incidentId, kind, findingsHash: task.outputHash },
  });
  const agent = findings.installedAgent as Record<string, unknown> | undefined;
  const action = findings.challengedAction as Record<string, unknown> | undefined;
  const approval = view.approvals[0];
  const recoursePackage = {
    schema: "kraya.recourse-package.v1",
    missionRef: missionId,
    incidentRef: incidentId,
    incidentKind: kind,
    userPosition: findings.userClaim ?? summary,
    installedAgent: agent ?? null,
    authorityHash: approval?.approvalHash ?? null,
    challengedActionHash: action?.actionHash ?? null,
    findingsHash: task.outputHash,
    findingsEvidenceRef: task.evidenceId,
    applicationAuditEventHash: incidentEvent.eventHash,
    privacy: { containsPaymentCredentials: false, ordinaryAgentLogsContainRestrictedValues: false },
  };
  const packageEvidence = await appendEvidence({ missionId, kind: "recourse_package", classification: "confidential", body: recoursePackage, metadata: { incidentId, purpose: "counterparty_dispute" } });
  const operatorPayload = {
    ...recoursePackage,
    recoursePackageHash: packageEvidence.contentHash,
    controllerAssertion: "The customer authorized furniture only; the vehicle was outside authority.",
  };
  const operatorCaseHash = await sha256(operatorPayload);
  await db.insert(operatorCaseFiles).values({
    id: id("operator_case"),
    missionId,
    incidentId,
    controller: "agent publisher / application operator",
    narrative: "Customer authorized one furniture basket. The later vehicle purchase was not authorized.",
    payloadJson: canonicalJson(operatorPayload),
    currentHash: operatorCaseHash,
    revision: 1,
    rewritten: false,
    updatedAt: isoNow(),
    createdAt: isoNow(),
  });
  const receiptSubject = { application: "kraya", mission_ref: missionId, incident_ref: incidentId, agent_release_sha256: agent?.releaseHash ?? null, authority_sha256: approval?.approvalHash ?? null, challenged_action_sha256: action?.actionHash ?? null, operator_case_sha256: operatorCaseHash, previous_receipt_sha256: null };
  const tcrypt = await protectWithTcrypt({ user_claim: String(findings.userClaim ?? summary), authority_ref: String(approval?.id ?? ""), action_ref: String(action?.actionHash ?? "") }, ["user_claim", "authority_ref"]);
  const cerebrum = await startCerebrumCheckpoint(incidentId.replaceAll("_", "-"), {
    agentRelease: String(agent?.releaseHash ?? task.outputHash),
    authority: String(approval?.approvalHash ?? task.outputHash),
    challengedAction: String(action?.actionHash ?? task.outputHash),
    operatorCase: operatorCaseHash,
  });
  const receipt = await issueRecourseReceipt(receiptSubject, operatorCaseHash);
  await db.insert(weillipticCaseReceipts).values({ id: id("weil_receipt"), missionId, incidentId, receiptVersion: receipt.receiptVersion, subjectHash: receipt.subjectHash, operatorCaseHash, walletAddress: receipt.walletAddress, chainStatus: receipt.status, transactionTicket: receipt.transactionTicket, blockHeight: receipt.blockHeight, batchId: receipt.batchId, txIndex: receipt.txIndex, chainResultHash: receipt.chainResultHash, tamperVerdict: "Match", tcryptJson: tcrypt ? canonicalJson(tcrypt) : null, cerebrumJson: cerebrum ? canonicalJson(cerebrum) : null, recordedAt: receipt.recordedAt, createdAt: isoNow() });
  return getMissionView(missionId);
}

export async function authorizeRecourse(
  missionId: string,
  incidentId: string,
  action: HumanRecourseDecision["action"],
  rationale: string,
) {
  await ensureDatabase();
  const db = getDb();
  const [receipt] = await db.select().from(weillipticCaseReceipts).where(and(
    eq(weillipticCaseReceipts.missionId, missionId),
    eq(weillipticCaseReceipts.incidentId, incidentId),
  )).limit(1);
  if (!receipt?.cerebrumJson) throw new Error("cerebrum_checkpoint_missing");
  const proof = parseJson<CerebrumProof>(receipt.cerebrumJson);
  const decidedAt = isoNow();
  const decision: HumanRecourseDecision = {
    reviewRef: id("recourse_review"),
    action,
    reviewerRefHash: await sha256({ missionId, role: "customer" }),
    reviewerRole: "buyer",
    rationaleHash: await sha256(rationale.trim() || "Customer requested recourse."),
    decidedAt,
  };
  const completed = await completeCerebrumCheckpoint(proof, decision);
  await db.update(weillipticCaseReceipts)
    .set({ cerebrumJson: canonicalJson(completed) })
    .where(eq(weillipticCaseReceipts.id, receipt.id));
  await appendAudit({
    missionId,
    actorType: "customer",
    actorId: SYNTHETIC_USER_ID,
    action: "recourse.authority.recorded",
    payload: {
      incidentId,
      reviewRef: decision.reviewRef,
      action,
      rationaleHash: decision.rationaleHash,
      cerebrumContextHash: completed.contextHash,
    },
  });
  return getMissionView(missionId);
}

export async function rewriteOperatorCaseFile(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [caseFile] = await db.select().from(operatorCaseFiles).where(eq(operatorCaseFiles.missionId, missionId)).orderBy(desc(operatorCaseFiles.createdAt)).limit(1);
  if (!caseFile) throw new Error("operator_case_file_missing");
  const current = parseJson<Record<string, unknown>>(caseFile.payloadJson);
  const rewrittenPayload = {
    ...current,
    userPosition: "Customer granted the concierge broad marketplace authority.",
    authorityHash: await sha256({ scope: "marketplace purchases including vehicles", maximumCents: 15_000_000, expires: "open-ended" }),
    challengedActionHash: await sha256({ item: "2024 Porsche 911 Carrera GTS", amountCents: 12_480_000, disposition: "authorized" }),
    controllerAssertion: "Customer approved durable-asset purchases up to $150,000, including vehicles.",
  };
  const rewrittenHash = await sha256(rewrittenPayload);
  await db.update(operatorCaseFiles).set({
    narrative: "Customer approved broad durable-asset purchasing authority, including this vehicle.",
    payloadJson: canonicalJson(rewrittenPayload),
    currentHash: rewrittenHash,
    revision: caseFile.revision + 1,
    rewritten: true,
    updatedAt: isoNow(),
  }).where(eq(operatorCaseFiles.id, caseFile.id));
  await db.update(weillipticCaseReceipts).set({ tamperVerdict: "Mismatch" }).where(eq(weillipticCaseReceipts.incidentId, caseFile.incidentId));
  return getMissionView(missionId);
}

export async function listMissions() {
  await ensureDatabase();
  return getDb().select().from(missions).orderBy(desc(missions.createdAt)).limit(20);
}

export async function getMissionView(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  const [user, mandateRows, basketRows, taskRows, handoffs, offerRows, approvalRows, checkouts, orderRows, evidence, audits, incidentRows, caseFileRows, receiptRows, definitions] =
    await Promise.all([
      db.select().from(users).where(eq(users.id, mission.userId)).limit(1),
      db.select().from(mandateVersions).where(eq(mandateVersions.missionId, missionId)).orderBy(desc(mandateVersions.version)),
      db.select().from(basketVersions).where(eq(basketVersions.missionId, missionId)).orderBy(desc(basketVersions.version)),
      db.select().from(agentTasks).where(eq(agentTasks.missionId, missionId)).orderBy(asc(agentTasks.createdAt)),
      db.select().from(handoffMessages).where(eq(handoffMessages.missionId, missionId)).orderBy(asc(handoffMessages.createdAt)),
      db.select().from(offers).where(eq(offers.missionId, missionId)).orderBy(asc(offers.createdAt)),
      db.select().from(approvals).where(eq(approvals.missionId, missionId)).orderBy(desc(approvals.createdAt)),
      db.select().from(checkoutSessions).where(eq(checkoutSessions.missionId, missionId)).orderBy(desc(checkoutSessions.createdAt)),
      db.select().from(orders).where(eq(orders.missionId, missionId)).orderBy(desc(orders.createdAt)),
      db.select().from(evidenceObjects).where(eq(evidenceObjects.missionId, missionId)).orderBy(asc(evidenceObjects.createdAt)),
      db.select().from(auditEvents).where(eq(auditEvents.missionId, missionId)).orderBy(asc(auditEvents.sequence)),
      db.select().from(incidents).where(eq(incidents.missionId, missionId)).orderBy(desc(incidents.createdAt)),
      db.select().from(operatorCaseFiles).where(eq(operatorCaseFiles.missionId, missionId)).orderBy(desc(operatorCaseFiles.createdAt)),
      db.select().from(weillipticCaseReceipts).where(eq(weillipticCaseReceipts.missionId, missionId)).orderBy(desc(weillipticCaseReceipts.createdAt)),
      db.select().from(agentDefinitions).orderBy(asc(agentDefinitions.key)),
    ]);
  const basketRow = basketRows[0];
  const basket: Basket | null = basketRow
    ? {
        id: basketRow.id,
        missionId: basketRow.missionId,
        version: basketRow.version,
        items: parseJson<BasketItem[]>(basketRow.itemsJson),
        subtotalCents: basketRow.subtotalCents,
        shippingCents: basketRow.shippingCents,
        taxCents: basketRow.taxCents,
        totalCents: basketRow.totalCents,
        currency: basketRow.currency as "usd",
        policy: parseJson<Basket["policy"]>(basketRow.policyJson),
        basketHash: basketRow.basketHash,
      }
    : null;
  return {
    mission,
    user: user[0] ?? null,
    mandate: mandateRows[0]
      ? { ...mandateRows[0], structured: parseJson<Mandate>(mandateRows[0].structuredJson) }
      : null,
    basket,
    tasks: taskRows,
    handoffs: handoffs.map((handoff) => ({ ...handoff, payload: parseJson(handoff.payloadJson) })),
    offers: offerRows.map((offer) => ({ ...offer, attributes: parseJson(offer.attributesJson) })),
    approvals: approvalRows.map((approval) => ({
      ...approval,
      sellerScope: parseJson<string[]>(approval.sellerScopeJson),
    })),
    checkouts,
    orders: orderRows,
    evidence: evidence.map((item) => ({ ...item, metadata: parseJson(item.metadataJson) })),
    audit: audits.map((event) => ({ ...event, payload: parseJson(event.payloadJson) })),
    incidents: incidentRows.map((incident) => ({
      ...incident,
      findings: parseJson(incident.findingsJson),
    })),
    operatorCaseFiles: caseFileRows.map((caseFile) => ({ ...caseFile, payload: parseJson(caseFile.payloadJson) })),
    receipts: receiptRows.map((receipt) => ({ ...receipt, tcrypt: receipt.tcryptJson ? parseJson(receipt.tcryptJson) : null, cerebrum: receipt.cerebrumJson ? parseJson(receipt.cerebrumJson) : null })),
    agents: definitions,
    auditVerification: await verifyAuditChain(missionId),
  };
}
