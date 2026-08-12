# Kraya

Kraya is an accountable agentic-commerce application that turns a customer mandate into a multi-merchant purchase while preserving the evidence required to explain, investigate, or dispute the result.

The public product is named **Kraya**, from Sanskrit *kraya* (purchase or purchase price). The repository is intentionally named `kravya`.

## Product story

A customer asks Kraya to build a complete home office under a fixed budget, within dimensional and delivery constraints, and with a specific visual direction. A constellation of bounded agents interprets the mandate, requests structured offers from independent merchant surfaces, composes a compatible basket, verifies policy, and stops at an exact human approval boundary before payment.

The primary incident scenario follows a terracotta rug whose catalog metadata can be interpreted as either orange-red or red-orange. Kraya can reconstruct the customer instruction, catalog version, product attributes, agent handoffs, basket shown for approval, payment authority, and resulting order without relying on an agent's memory.

## What makes it real

- Durable workflow state and agent-to-agent messages live in Cloudflare D1, not browser memory.
- Every specialist has a versioned identity, typed input/output contract, purpose-scoped data grant, retry state, and evidence commitments.
- Merchant catalogs and ACP-style checkout endpoints are authoritative server surfaces.
- Money, budget enforcement, dimensions, policy checks, approval authority, and order state are deterministic code.
- OpenAI Responses API integration uses Structured Outputs and fails closed for arbitrary natural-language mandates when no provider is configured.
- Stripe Checkout and webhook verification are real test-mode integrations when credentials are configured. There is no pretend successful payment.
- Stripe Shared Payment Token support is capability-gated because Agentic Commerce Suite access remains a private-preview entitlement.
- Evidence objects and audit events are append-only and hash-linked. Restricted values are represented by opaque grants and commitments in ordinary agent traffic.

## Product surfaces

- **Shop** - customer mandate, agent progress, basket, approval, and checkout.
- **Operations** - mission status, agent tasks, handoffs, merchant offers, and control gates.
- **Evidence** - the exact lineage from customer intent through catalog snapshots, policy, approval, and payment.
- **Incident lab** - non-mutating challenges that demonstrate stale catalog data, altered handoffs, missing approval, and payment-scope mismatch.

## Local development

Prerequisites: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

The local application uses an isolated D1 database. The default home-office mission can run without external credentials using a clearly labeled, versioned template mandate. Arbitrary natural-language parsing requires `OPENAI_API_KEY`. Payment requires Stripe test credentials.

Copy `.env.example` to `.env.local` and provide only the integrations you intend to exercise. Never commit real customer data or secrets.

## Verification

```bash
npm run db:generate
npm run lint
npm run build
npm test
```

See [architecture](docs/architecture.md), [agent contracts](docs/agent-contracts.md), [security and privacy](docs/security-and-privacy.md), and [claim/evidence matrix](docs/claim-evidence-matrix.md).

## Truthfulness boundary

All included customers, addresses, merchants, catalogs, orders, and incidents are synthetic. Kraya is not a production card vault, merchant of record, tax service, or legal determination system. A conventional hash chain is operator-controlled evidence, not independent non-repudiation. A Stripe API object proves only what Stripe processed; it does not prove that a product description or agent judgment was true.
