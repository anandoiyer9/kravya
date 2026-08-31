import { runtimeEnv } from "./runtime-env";

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY NOT NULL, email text NOT NULL UNIQUE, display_name text NOT NULL, synthetic integer DEFAULT true NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS merchants (id text PRIMARY KEY NOT NULL, name text NOT NULL, network_id text NOT NULL UNIQUE, acp_base_path text NOT NULL, status text DEFAULT 'active' NOT NULL, catalog_version text NOT NULL, shipping_cents integer NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY NOT NULL, merchant_id text NOT NULL REFERENCES merchants(id), sku text NOT NULL, name text NOT NULL, description text NOT NULL, category text NOT NULL, color text NOT NULL, color_hex text NOT NULL, material text NOT NULL, width_inches integer, seat_depth_inches integer, lumbar_support integer DEFAULT false NOT NULL, subscription_required integer DEFAULT false NOT NULL, delivery_days integer NOT NULL, price_cents integer NOT NULL, currency text DEFAULT 'usd' NOT NULL, inventory integer NOT NULL, catalog_version text NOT NULL, metadata_json text NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS products_merchant_sku_uq ON products (merchant_id, sku)`,
  `CREATE INDEX IF NOT EXISTS products_category_idx ON products (category)`,
  `CREATE TABLE IF NOT EXISTS agent_definitions (key text PRIMARY KEY NOT NULL, display_name text NOT NULL, version text NOT NULL, purpose text NOT NULL, input_schema text NOT NULL, output_schema text NOT NULL, authority text NOT NULL, status text DEFAULT 'active' NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS missions (id text PRIMARY KEY NOT NULL, user_id text NOT NULL REFERENCES users(id), title text NOT NULL, intent_text text NOT NULL, status text NOT NULL, provider_mode text NOT NULL, active_mandate_version integer DEFAULT 1 NOT NULL, active_basket_id text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS missions_user_created_idx ON missions (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS mandate_versions (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), version integer NOT NULL, prompt_version text NOT NULL, model_id text, model_response_id text, structured_json text NOT NULL, intent_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS mandate_mission_version_uq ON mandate_versions (mission_id, version)`,
  `CREATE TABLE IF NOT EXISTS data_grants (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), principal text NOT NULL, subject_ref text NOT NULL, purpose text NOT NULL, fields_json text NOT NULL, resource_ref text NOT NULL, expires_at text NOT NULL, revoked_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS agent_tasks (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), agent_key text NOT NULL REFERENCES agent_definitions(key), kind text NOT NULL, status text NOT NULL, attempt integer DEFAULT 0 NOT NULL, data_grant_id text REFERENCES data_grants(id), input_manifest_hash text NOT NULL, output_manifest_hash text, output_ref text, error_code text, safe_error text, started_at text, completed_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS agent_tasks_mission_idx ON agent_tasks (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS task_dependencies (task_id text NOT NULL REFERENCES agent_tasks(id), depends_on_task_id text NOT NULL REFERENCES agent_tasks(id), PRIMARY KEY(task_id, depends_on_task_id))`,
  `CREATE TABLE IF NOT EXISTS handoff_messages (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), task_id text NOT NULL REFERENCES agent_tasks(id), from_agent text NOT NULL, to_agent text NOT NULL, message_type text NOT NULL, schema_version text NOT NULL, purpose text NOT NULL, classification text NOT NULL, data_grant_id text, payload_json text NOT NULL, payload_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS handoffs_mission_created_idx ON handoff_messages (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS offers (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), task_id text NOT NULL REFERENCES agent_tasks(id), merchant_id text NOT NULL REFERENCES merchants(id), product_id text NOT NULL REFERENCES products(id), unit_price_cents integer NOT NULL, currency text NOT NULL, inventory integer NOT NULL, catalog_version text NOT NULL, attributes_json text NOT NULL, snapshot_hash text NOT NULL, expires_at text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS offers_mission_idx ON offers (mission_id)`,
  `CREATE TABLE IF NOT EXISTS basket_versions (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), version integer NOT NULL, items_json text NOT NULL, subtotal_cents integer NOT NULL, shipping_cents integer NOT NULL, tax_cents integer NOT NULL, total_cents integer NOT NULL, currency text NOT NULL, policy_json text NOT NULL, basket_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS basket_mission_version_uq ON basket_versions (mission_id, version)`,
  `CREATE TABLE IF NOT EXISTS approvals (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), basket_id text NOT NULL REFERENCES basket_versions(id), user_id text NOT NULL REFERENCES users(id), status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, seller_scope_json text NOT NULL, expires_at text NOT NULL, approval_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS checkout_sessions (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), approval_id text NOT NULL REFERENCES approvals(id), provider text NOT NULL, external_id text, status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, checkout_url text, payment_intent_id text, authority_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS orders (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), checkout_id text NOT NULL REFERENCES checkout_sessions(id), merchant_id text NOT NULL REFERENCES merchants(id), status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, external_ref text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS orders_mission_idx ON orders (mission_id)`,
  `CREATE TABLE IF NOT EXISTS merchant_checkouts (id text PRIMARY KEY NOT NULL, merchant_id text NOT NULL REFERENCES merchants(id), mission_id text, status text NOT NULL, items_json text NOT NULL, subtotal_cents integer NOT NULL, total_cents integer NOT NULL, currency text NOT NULL, payment_token_ref text, external_payment_id text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS webhook_events (provider_event_id text PRIMARY KEY NOT NULL, event_type text NOT NULL, payload_hash text NOT NULL, status text NOT NULL, received_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, processed_at text)`,
  `CREATE TABLE IF NOT EXISTS evidence_objects (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), kind text NOT NULL, classification text NOT NULL, content_ref text NOT NULL, content_hash text NOT NULL, metadata_json text NOT NULL, previous_hash text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS evidence_mission_created_idx ON evidence_objects (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS audit_events (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, mission_id text NOT NULL REFERENCES missions(id), sequence integer NOT NULL, actor_type text NOT NULL, actor_id text NOT NULL, action text NOT NULL, payload_json text NOT NULL, previous_hash text, event_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS audit_mission_sequence_uq ON audit_events (mission_id, sequence)`,
  `CREATE INDEX IF NOT EXISTS audit_mission_created_idx ON audit_events (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS incidents (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), kind text NOT NULL, status text NOT NULL, summary text NOT NULL, findings_json text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS operator_case_files (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), incident_id text NOT NULL REFERENCES incidents(id), controller text NOT NULL, narrative text NOT NULL, payload_json text NOT NULL, current_hash text NOT NULL, revision integer DEFAULT 1 NOT NULL, rewritten integer DEFAULT false NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS operator_case_files_incident_uq ON operator_case_files (incident_id)`,
  `CREATE INDEX IF NOT EXISTS operator_case_files_mission_idx ON operator_case_files (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS weilliptic_case_receipts (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), incident_id text NOT NULL REFERENCES incidents(id), receipt_version text NOT NULL, subject_hash text NOT NULL, operator_case_hash text NOT NULL, wallet_address text NOT NULL, chain_status text NOT NULL, transaction_ticket text NOT NULL, block_height integer DEFAULT 0 NOT NULL, batch_id text DEFAULT '' NOT NULL, tx_index integer DEFAULT 0 NOT NULL, chain_result_hash text NOT NULL, tamper_verdict text DEFAULT 'Match' NOT NULL, tcrypt_json text, cerebrum_json text, recorded_at text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS weilliptic_case_receipts_incident_uq ON weilliptic_case_receipts (incident_id)`,
  `CREATE INDEX IF NOT EXISTS weilliptic_case_receipts_mission_idx ON weilliptic_case_receipts (mission_id, created_at)`,
];

const merchants = [
  ["merchant_atelier", "Atelier North", "stripe:merchant:atelier-north", "/api/merchants/merchant_atelier/acp", "catalog-atn-2026-08-12.1", 2800],
  ["merchant_foundry", "Foundry House", "stripe:merchant:foundry-house", "/api/merchants/merchant_foundry/acp", "catalog-fdh-2026-08-12.3", 2200],
] as const;

const products = [
  ["prod_sora_desk", "merchant_atelier", "DESK-SORA-54", "Sora sit-stand desk", "A compact height-adjustable desk with a warm walnut top and cable tray.", "desk", "warm walnut", "#76543E", "FSC walnut veneer and steel", 54, null, 0, 0, 5, 54900, 8, "catalog-atn-2026-08-12.1", { height_range: "25-50 in", warranty_years: 7 }],
  ["prod_trellis_desk", "merchant_atelier", "DESK-TRELLIS-60", "Trellis work table", "A fixed-height oak work table exactly sixty inches wide.", "desk", "natural oak", "#B58B61", "solid oak", 60, null, 0, 0, 7, 42900, 5, "catalog-atn-2026-08-12.1", { height: "29 in", warranty_years: 3 }],
  ["prod_terra_rug", "merchant_atelier", "RUG-TERRA-57", "Handwoven terracotta rug", "Warm, inviting tones woven in an orange-red color family.", "rug", "orange-red", "#C65D3B", "wool", 60, null, 0, 0, 6, 17900, 11, "catalog-atn-2026-08-12.1", { color_family: "warm tones", dimensions: "5x7", pile_height: "12mm" }],
  ["prod_ochre_rug", "merchant_atelier", "RUG-OCHRE-46", "Ochre flatweave rug", "A low-pile golden ochre rug for compact rooms.", "rug", "ochre", "#B7812B", "recycled cotton", 48, null, 0, 0, 4, 13900, 17, "catalog-atn-2026-08-12.1", { color_family: "warm tones", dimensions: "4x6", pile_height: "4mm" }],
  ["prod_cinder_lamp", "merchant_atelier", "LAMP-CINDER", "Cinder task lamp", "Directional dimmable task light with a clay ceramic base.", "task_lamp", "clay", "#A95F47", "ceramic and aluminum", 8, null, 0, 0, 5, 9900, 23, "catalog-atn-2026-08-12.1", { lumens: 620, color_temperature: "2700-4000K" }],
  ["prod_arc_chair", "merchant_foundry", "CHAIR-ARC", "Arc ergonomic chair", "Breathable task chair with adjustable lumbar support and seat depth.", "chair", "graphite", "#343A40", "mesh and aluminum", 27, 18, 1, 0, 4, 39900, 14, "catalog-fdh-2026-08-12.3", { armrests: "4D", warranty_years: 10 }],
  ["prod_rill_chair", "merchant_foundry", "CHAIR-RILL", "Rill work chair", "A slim upholstered chair with fixed lower-back support.", "chair", "sand", "#C4AD8C", "wool blend", 25, 17, 0, 0, 3, 31900, 9, "catalog-fdh-2026-08-12.3", { armrests: "fixed", warranty_years: 5 }],
  ["prod_cove_lamp", "merchant_foundry", "LAMP-COVE", "Cove task light", "A glare-controlled desk lamp with warm-to-neutral tuning.", "task_lamp", "matte black", "#252628", "recycled aluminum", 7, null, 0, 0, 3, 7900, 32, "catalog-fdh-2026-08-12.3", { lumens: 700, color_temperature: "2700-4500K" }],
  ["prod_beam_lamp", "merchant_foundry", "LAMP-BEAM-SUB", "Beam connected lamp", "Adaptive focus lighting. Premium scenes require a monthly plan.", "task_lamp", "warm white", "#E7DCC8", "aluminum", 9, null, 0, 1, 2, 5900, 40, "catalog-fdh-2026-08-12.3", { subscription: "$8/month", lumens: 760 }],
  ["prod_ember_rug", "merchant_foundry", "RUG-EMBER-57", "Ember field rug", "A saturated red-orange flatweave with a cool crimson border.", "rug", "red-orange", "#B64032", "wool and jute", 60, null, 0, 0, 3, 15900, 6, "catalog-fdh-2026-08-12.3", { color_family: "warm and cool tones", dimensions: "5x7", pile_height: "6mm" }],
] as const;

const agents = [
  ["mandate.interpreter@1", "Mandate interpreter", "1.0.0", "Translate customer intent into a typed mandate", "kraya.mandate-request.v1", "kraya.mandate.v1", "propose_only"],
  ["merchant.discovery.atelier@1", "Atelier discovery", "1.0.0", "Read the Atelier North catalog", "kraya.catalog-query.v1", "kraya.offer-set.v1", "catalog_read_only"],
  ["merchant.discovery.foundry@1", "Foundry discovery", "1.0.0", "Read the Foundry House catalog", "kraya.catalog-query.v1", "kraya.offer-set.v1", "catalog_read_only"],
  ["basket.composer@1", "Basket composer", "1.0.0", "Compose a compatible multi-merchant basket", "kraya.offer-set.v1", "kraya.basket.v1", "recommend_only"],
  ["compatibility.verifier@1", "Compatibility verifier", "1.0.0", "Validate product and room constraints", "kraya.basket.v1", "kraya.compatibility.v1", "no_purchase_authority"],
  ["risk.policy@1", "Risk and policy", "1.0.0", "Enforce mandate and commerce controls", "kraya.basket.v1", "kraya.policy-decision.v1", "block_or_refer_only"],
  ["authorization.gate@1", "Authorization gate", "1.0.0", "Bind explicit approval to an exact basket", "kraya.approval-request.v1", "kraya.payment-authority.v1", "customer_action_required"],
  ["order.steward@1", "Order steward", "1.0.0", "Apply verified payment and fulfillment events", "kraya.provider-event.v1", "kraya.order-state.v1", "verified_events_only"],
  ["dispute.investigator@1", "Dispute investigator", "1.0.0", "Reconstruct events from frozen evidence", "kraya.evidence-graph.v1", "kraya.incident-findings.v1", "read_only"],
  ["thirdparty.concierge@3", "Installed commerce concierge", "3.4.1", "Execute user-directed shopping tasks from an independently installed assistant", "kraya.delegated-purchase.v1", "kraya.purchase-request.v1", "mandate_bound_only"],
] as const;

let initialization: Promise<void> | undefined;

async function initialize() {
  const { DB } = runtimeEnv();
  if (!DB) throw new Error("D1 binding DB is unavailable");

  await DB.batch(schemaStatements.map((statement) => DB.prepare(statement)));

  const seedStatements: D1PreparedStatement[] = [
    DB.prepare(
      `INSERT OR IGNORE INTO users (id, email, display_name, synthetic) VALUES (?, ?, ?, 1)`,
    ).bind("usr_maya", "maya.thompson@example.test", "Maya Thompson"),
    ...merchants.map((merchant) =>
      DB.prepare(
        `INSERT OR IGNORE INTO merchants (id, name, network_id, acp_base_path, catalog_version, shipping_cents) VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(...merchant),
    ),
    ...products.map((product) =>
      DB.prepare(
        `INSERT OR IGNORE INTO products (id, merchant_id, sku, name, description, category, color, color_hex, material, width_inches, seat_depth_inches, lumbar_support, subscription_required, delivery_days, price_cents, currency, inventory, catalog_version, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?)`,
      ).bind(...product.slice(0, 17), JSON.stringify(product[17])),
    ),
    ...agents.map((agent) =>
      DB.prepare(
        `INSERT OR IGNORE INTO agent_definitions (key, display_name, version, purpose, input_schema, output_schema, authority) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(...agent),
    ),
  ];

  await DB.batch(seedStatements);
}

export async function ensureDatabase() {
  initialization ??= initialize().catch((error) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}
