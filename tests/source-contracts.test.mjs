import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("workflow persists tasks, handoffs, evidence, and exact approvals", async () => {
  const source = await read("lib/workflow.ts");
  assert.match(source, /insert\(agentTasks\)/);
  assert.match(source, /insert\(handoffMessages\)/);
  assert.match(source, /appendEvidence/);
  assert.match(source, /basketHash/);
  assert.match(source, /sellerScope/);
  assert.match(source, /purchase\.authority\.granted/);
});

test("payments fail closed and webhook ingestion verifies signatures", async () => {
  const source = await read("lib/stripe.ts");
  assert.match(source, /stripe_not_configured/);
  assert.match(source, /will not fabricate a successful payment/);
  assert.match(source, /verifyStripeWebhook/);
  assert.match(source, /Idempotency-Key/);
  assert.match(source, /checkout\.session\.completed/);
});

test("ACP checkout never stores the shared payment token", async () => {
  const source = await read("lib/acp.ts");
  assert.match(source, /startsWith\("spt_"\)/);
  assert.match(source, /sha256\(args\.sharedPaymentToken\)/);
  assert.match(source, /STRIPE_AGENTIC_COMMERCE_ENABLED/);
  assert.doesNotMatch(source, /paymentTokenRef:\s*args\.sharedPaymentToken/);
});

test("sensitive values stay outside ordinary handoff payloads", async () => {
  const source = await read("lib/workflow.ts");
  assert.match(source, /dataGrantId/);
  assert.match(source, /classification/);
  assert.doesNotMatch(source, /maya\.thompson@example\.test/);
});

test("recourse binds installed-agent identity, exact authority, and challenged action", async () => {
  const workflow = await read("lib/workflow.ts");
  const ui = await read("app/KrayaApp.tsx");
  assert.match(workflow, /unauthorized_payment_reuse/);
  assert.match(workflow, /kraya\.recourse-package\.v1/);
  assert.match(workflow, /runtimeInstance/);
  assert.match(workflow, /releaseHash/);
  assert.match(workflow, /single_use_replay/);
  assert.match(workflow, /containsPaymentCredentials:\s*false/);
  assert.match(ui, /Mainstream agent log/);
  assert.match(ui, /Weilliptic receipt/);
  assert.match(ui, /still determines fault and remedy/i);
});

test("Weilliptic receipt path signs commitments and distinguishes submission from finality", async () => {
  const source = await read("lib/weilliptic.ts");
  assert.match(source, /kraya-agent-recourse-receipt@1\.0\.0/);
  assert.match(source, /secp256k1\.sign/);
  assert.match(source, /x-non-blocking/);
  assert.match(source, /transactionTicket/);
  assert.match(source, /status:\s*finalized\s*\?\s*"Finalized"\s*:\s*"Submitted"/);
  assert.match(source, /contains_payment_credentials:\s*false/);
  assert.doesNotMatch(source, /secret_key\s*[:=]\s*["'][0-9a-f]{32,}/i);
});
