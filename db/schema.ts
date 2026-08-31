import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  synthetic: integer("synthetic", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const merchants = sqliteTable("merchants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  networkId: text("network_id").notNull().unique(),
  acpBasePath: text("acp_base_path").notNull(),
  status: text("status").notNull().default("active"),
  catalogVersion: text("catalog_version").notNull(),
  shippingCents: integer("shipping_cents").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    merchantId: text("merchant_id")
      .notNull()
      .references(() => merchants.id),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    color: text("color").notNull(),
    colorHex: text("color_hex").notNull(),
    material: text("material").notNull(),
    widthInches: integer("width_inches"),
    seatDepthInches: integer("seat_depth_inches"),
    lumbarSupport: integer("lumbar_support", { mode: "boolean" })
      .notNull()
      .default(false),
    subscriptionRequired: integer("subscription_required", { mode: "boolean" })
      .notNull()
      .default(false),
    deliveryDays: integer("delivery_days").notNull(),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("usd"),
    inventory: integer("inventory").notNull(),
    catalogVersion: text("catalog_version").notNull(),
    metadataJson: text("metadata_json").notNull(),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("products_merchant_sku_uq").on(table.merchantId, table.sku),
    index("products_category_idx").on(table.category),
  ],
);

export const agentDefinitions = sqliteTable("agent_definitions", {
  key: text("key").primaryKey(),
  displayName: text("display_name").notNull(),
  version: text("version").notNull(),
  purpose: text("purpose").notNull(),
  inputSchema: text("input_schema").notNull(),
  outputSchema: text("output_schema").notNull(),
  authority: text("authority").notNull(),
  status: text("status").notNull().default("active"),
});

export const missions = sqliteTable(
  "missions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    intentText: text("intent_text").notNull(),
    status: text("status").notNull(),
    providerMode: text("provider_mode").notNull(),
    activeMandateVersion: integer("active_mandate_version").notNull().default(1),
    activeBasketId: text("active_basket_id"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("missions_user_created_idx").on(table.userId, table.createdAt)],
);

export const mandateVersions = sqliteTable(
  "mandate_versions",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    version: integer("version").notNull(),
    promptVersion: text("prompt_version").notNull(),
    modelId: text("model_id"),
    modelResponseId: text("model_response_id"),
    structuredJson: text("structured_json").notNull(),
    intentHash: text("intent_hash").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex("mandate_mission_version_uq").on(table.missionId, table.version)],
);

export const dataGrants = sqliteTable("data_grants", {
  id: text("id").primaryKey(),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id),
  principal: text("principal").notNull(),
  subjectRef: text("subject_ref").notNull(),
  purpose: text("purpose").notNull(),
  fieldsJson: text("fields_json").notNull(),
  resourceRef: text("resource_ref").notNull(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const agentTasks = sqliteTable(
  "agent_tasks",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    agentKey: text("agent_key")
      .notNull()
      .references(() => agentDefinitions.key),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    attempt: integer("attempt").notNull().default(0),
    dataGrantId: text("data_grant_id").references(() => dataGrants.id),
    inputManifestHash: text("input_manifest_hash").notNull(),
    outputManifestHash: text("output_manifest_hash"),
    outputRef: text("output_ref"),
    errorCode: text("error_code"),
    safeError: text("safe_error"),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("agent_tasks_mission_idx").on(table.missionId, table.createdAt)],
);

export const taskDependencies = sqliteTable(
  "task_dependencies",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => agentTasks.id),
    dependsOnTaskId: text("depends_on_task_id")
      .notNull()
      .references(() => agentTasks.id),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.dependsOnTaskId] })],
);

export const handoffMessages = sqliteTable(
  "handoff_messages",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    taskId: text("task_id")
      .notNull()
      .references(() => agentTasks.id),
    fromAgent: text("from_agent").notNull(),
    toAgent: text("to_agent").notNull(),
    messageType: text("message_type").notNull(),
    schemaVersion: text("schema_version").notNull(),
    purpose: text("purpose").notNull(),
    classification: text("classification").notNull(),
    dataGrantId: text("data_grant_id"),
    payloadJson: text("payload_json").notNull(),
    payloadHash: text("payload_hash").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("handoffs_mission_created_idx").on(table.missionId, table.createdAt)],
);

export const offers = sqliteTable(
  "offers",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    taskId: text("task_id")
      .notNull()
      .references(() => agentTasks.id),
    merchantId: text("merchant_id")
      .notNull()
      .references(() => merchants.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    unitPriceCents: integer("unit_price_cents").notNull(),
    currency: text("currency").notNull(),
    inventory: integer("inventory").notNull(),
    catalogVersion: text("catalog_version").notNull(),
    attributesJson: text("attributes_json").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("offers_mission_idx").on(table.missionId)],
);

export const basketVersions = sqliteTable(
  "basket_versions",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    version: integer("version").notNull(),
    itemsJson: text("items_json").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull(),
    taxCents: integer("tax_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull(),
    policyJson: text("policy_json").notNull(),
    basketHash: text("basket_hash").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex("basket_mission_version_uq").on(table.missionId, table.version)],
);

export const approvals = sqliteTable("approvals", {
  id: text("id").primaryKey(),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id),
  basketId: text("basket_id")
    .notNull()
    .references(() => basketVersions.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  sellerScopeJson: text("seller_scope_json").notNull(),
  expiresAt: text("expires_at").notNull(),
  approvalHash: text("approval_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const checkoutSessions = sqliteTable("checkout_sessions", {
  id: text("id").primaryKey(),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id),
  approvalId: text("approval_id")
    .notNull()
    .references(() => approvals.id),
  provider: text("provider").notNull(),
  externalId: text("external_id"),
  status: text("status").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  checkoutUrl: text("checkout_url"),
  paymentIntentId: text("payment_intent_id"),
  authorityHash: text("authority_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    checkoutId: text("checkout_id")
      .notNull()
      .references(() => checkoutSessions.id),
    merchantId: text("merchant_id")
      .notNull()
      .references(() => merchants.id),
    status: text("status").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull(),
    externalRef: text("external_ref"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("orders_mission_idx").on(table.missionId)],
);

export const merchantCheckouts = sqliteTable("merchant_checkouts", {
  id: text("id").primaryKey(),
  merchantId: text("merchant_id")
    .notNull()
    .references(() => merchants.id),
  missionId: text("mission_id"),
  status: text("status").notNull(),
  itemsJson: text("items_json").notNull(),
  subtotalCents: integer("subtotal_cents").notNull(),
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull(),
  paymentTokenRef: text("payment_token_ref"),
  externalPaymentId: text("external_payment_id"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const webhookEvents = sqliteTable("webhook_events", {
  providerEventId: text("provider_event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  payloadHash: text("payload_hash").notNull(),
  status: text("status").notNull(),
  receivedAt: text("received_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  processedAt: text("processed_at"),
});

export const evidenceObjects = sqliteTable(
  "evidence_objects",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    kind: text("kind").notNull(),
    classification: text("classification").notNull(),
    contentRef: text("content_ref").notNull(),
    contentHash: text("content_hash").notNull(),
    metadataJson: text("metadata_json").notNull(),
    previousHash: text("previous_hash"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("evidence_mission_created_idx").on(table.missionId, table.createdAt)],
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id),
    sequence: integer("sequence").notNull(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    payloadJson: text("payload_json").notNull(),
    previousHash: text("previous_hash"),
    eventHash: text("event_hash").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("audit_mission_sequence_uq").on(table.missionId, table.sequence),
    index("audit_mission_created_idx").on(table.missionId, table.createdAt),
  ],
);

export const incidents = sqliteTable("incidents", {
  id: text("id").primaryKey(),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  summary: text("summary").notNull(),
  findingsJson: text("findings_json").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const operatorCaseFiles = sqliteTable(
  "operator_case_files",
  {
    id: text("id").primaryKey(),
    missionId: text("mission_id").notNull().references(() => missions.id),
    incidentId: text("incident_id").notNull().references(() => incidents.id),
    controller: text("controller").notNull(),
    narrative: text("narrative").notNull(),
    payloadJson: text("payload_json").notNull(),
    currentHash: text("current_hash").notNull(),
    revision: integer("revision").notNull().default(1),
    rewritten: integer("rewritten", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("operator_case_files_incident_uq").on(table.incidentId),
    index("operator_case_files_mission_idx").on(table.missionId, table.createdAt),
  ],
);

export const weillipticCaseReceipts = sqliteTable("weilliptic_case_receipts", {
  id: text("id").primaryKey(), missionId: text("mission_id").notNull().references(() => missions.id), incidentId: text("incident_id").notNull().references(() => incidents.id),
  receiptVersion: text("receipt_version").notNull(), subjectHash: text("subject_hash").notNull(), operatorCaseHash: text("operator_case_hash").notNull(), walletAddress: text("wallet_address").notNull(), chainStatus: text("chain_status").notNull(), transactionTicket: text("transaction_ticket").notNull(), blockHeight: integer("block_height").notNull().default(0), batchId: text("batch_id").notNull().default(""), txIndex: integer("tx_index").notNull().default(0), chainResultHash: text("chain_result_hash").notNull(), tamperVerdict: text("tamper_verdict").notNull().default("Match"), tcryptJson: text("tcrypt_json"), cerebrumJson: text("cerebrum_json"), recordedAt: text("recorded_at").notNull(), createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("weilliptic_case_receipts_incident_uq").on(table.incidentId), index("weilliptic_case_receipts_mission_idx").on(table.missionId, table.createdAt)]);
