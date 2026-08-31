# Kraya

Kraya is an accountable agentic-commerce application that turns a customer mandate into a multi-merchant purchase while preserving the evidence required to explain, investigate, or dispute the result.

The public product is named **Kraya**, from Sanskrit *kraya* (purchase or purchase price). The repository is intentionally named `kravya`.

## Product story

A customer asks Kraya to build a complete home office under a fixed budget, within dimensional and delivery constraints, and with a specific visual direction. A constellation of bounded agents interprets the mandate, requests structured offers from independent merchant surfaces, composes a compatible basket, verifies policy, and stops at an exact human approval boundary before payment.

The primary recourse scenario begins after an otherwise successful furniture purchase. A customer gave an independently installed commerce assistant one-use payment authority. The assistant later reused it to buy a $124,800 Porsche on eBay Motors. Kraya attributes the action to a specific agent release and runtime instance and compares it with the exact basket, amount, seller, expiry, and use limit.

This `weilliptic` branch starts from the identical operator-controlled case file. It then binds the original agent release, authority, challenged action, and case hash to a wallet-signed Weilliptic receipt. The Recourse workbench performs the same real database rewrite as `main`; the edited record receives a valid new local hash, while the receipt comparison changes to `Mismatch` and exposes the substitution. TCrypt mask/unmask and a Cerebrum human-authority checkpoint use current configured contract IDs and fail closed when those contracts are unavailable.

## What makes it real

- Durable workflow state and agent-to-agent messages live in Cloudflare D1, not browser memory.
- Every specialist has a versioned identity, typed input/output contract, purpose-scoped data grant, retry state, and evidence commitments.
- Merchant catalogs and ACP-style checkout endpoints are authoritative server surfaces.
- Money, budget enforcement, dimensions, policy checks, approval authority, and order state are deterministic code.
- OpenAI Responses API integration uses Structured Outputs and fails closed for arbitrary natural-language mandates when no provider is configured.
- Stripe Checkout and webhook verification are real test-mode integrations when credentials are configured. There is no pretend successful payment.
- Stripe Shared Payment Token support is capability-gated because Agentic Commerce Suite access remains a private-preview entitlement.
- Evidence objects and audit events are hash-linked, but remain under operator control. Restricted values are represented by opaque grants and commitments in ordinary agent traffic.
- Installed-agent attribution records publisher, package version, release hash, runtime instance, and authority contract.
- The operator case file is durable and intentionally mutable so the dispute weakness can be demonstrated rather than merely described.

## Product surfaces

- **Shop** - customer mandate, agent progress, basket, approval, and checkout.
- **Operations** - mission status, agent tasks, handoffs, merchant offers, and control gates.
- **Evidence** - the exact lineage from customer intent through catalog snapshots, policy, approval, and payment.
- **Recourse** - a user-versus-agent-publisher case, a persisted vendor-log rewrite, and catalog, handoff, and payment-scope reconstructions.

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

All included people, addresses, merchants, catalogs, orders, and incidents are controlled development records. Kraya is not a production card vault, merchant of record, tax service, or legal determination system. This branch’s application hash chain and case file remain operator-controlled. A Stripe API object proves only what Stripe processed.
