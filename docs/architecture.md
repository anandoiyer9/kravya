# Kraya architecture

Status: implementation baseline  
Scope: multi-merchant home-office purchase from mandate through payment and dispute evidence

## Design intent

Kraya separates probabilistic interpretation from deterministic commercial authority. Models may translate customer language and compare evidence. They cannot change money, approve a basket, mint payment authority, or mark an order paid.

```mermaid
flowchart LR
    Customer[Customer] --> UI[Kraya shop]
    UI --> API[Server control plane]
    API --> DB[(D1 system of record)]
    API --> O[Durable orchestrator]
    O --> M[Mandate agent]
    O --> D[Discovery agents]
    O --> B[Basket composer]
    O --> R[Risk and policy agent]
    D <--> ACP[Merchant ACP surfaces]
    B --> Gate[Human approval gate]
    Gate --> Stripe[Stripe test-mode checkout]
    Stripe --> Hook[Verified webhooks]
    Hook --> DB
    DB --> Evidence[Evidence and incident console]
    ThirdParty[Installed commerce agent] --> O
    Evidence --> Receipt[Weilliptic receipt transaction]
    Receipt --> Weil[(WeilChain)]
```

## Authority model

1. The customer creates a mandate draft.
2. The mandate agent returns a typed proposal. It has no purchase authority.
3. Merchant discovery agents obtain immutable catalog snapshots and offers.
4. The basket composer may recommend a basket only from committed offers.
5. Deterministic policy code validates budget, required categories, dimensions, delivery, subscriptions, and material changes.
6. The customer approves one exact basket version and amount.
7. The payment adapter may create checkout only for the approved seller set, currency, maximum amount, and expiry.
8. Only a verified Stripe webhook can transition a checkout to paid.

## Durable agent model

An agent is a versioned server-side capability, not a name in an animation. Every run persists:

- task identity, agent identity and contract version;
- status, attempts, start and completion timestamps;
- input and output manifests and SHA-256 commitments;
- purpose-scoped data grant;
- upstream dependencies;
- structured handoff messages;
- safe failure codes;
- evidence objects and audit-chain references.

The initial constellation contains the mandate interpreter, two merchant discovery agents, basket composer, compatibility verifier, risk/policy agent, authorization gate, order steward, and dispute investigator.

An independently installed agent is modeled as a real counterparty identity rather than a decorative node. Its record includes publisher, package version, release hash, install reference, runtime instance, declared permissions, and the exact authority reference it consumed.

## Merchant boundary

Each merchant exposes a separate, versioned catalog and ACP-shaped checkout interface. Merchant responses are untrusted input. Catalog HTML, metadata, descriptions, and support messages cannot expand tool permissions or override the customer mandate.

The repository includes two synthetic merchants so the workflow exercises real cross-merchant composition. Their catalog and checkout handlers use the same public contracts a separately deployed service would use.

## Model boundary

OpenAI Responses API calls use `store: false`, a versioned prompt, and strict Structured Outputs. The server validates the returned object again before persistence. Refusal, incomplete output, schema mismatch, missing credentials, or transport failure produces a persisted failed task; no substitute model answer is invented.

The versioned home-office template is a deterministic development input, not a model simulation. It allows policy, catalog, basket, approval, evidence, and incident paths to be tested without claiming an LLM call occurred.

## Payment boundary

The standard lane creates a Stripe Checkout Session in test mode after exact basket approval. Checkout completion is authoritative only after signature-verified webhook ingestion.

The ACP complete-checkout lane accepts a Stripe Shared Payment Token only when an explicit entitlement flag is enabled. The token is seller-, amount-, currency-, and expiry-scoped. Kraya never stores PAN, CVC, or raw payment credentials.

## Evidence model

Operational traces are redacted. Restricted payloads live outside ordinary agent messages; those messages carry opaque references and commitments. Each material state change appends a canonical JSON audit event linked to the prior event hash. Evidence packages contain facts and provenance—not hidden chain-of-thought.

## Recourse and external receipts

The application-held D1/R2 chain is useful for reconstruction but remains under the operator’s control. For a dispute against the agent maker, Kraya creates `kraya.recourse-package.v1` with the user position, installed-agent release, original authority, challenged-action hash, investigator findings, and application event hash. The full package remains confidential in R2.

`kraya-agent-recourse-receipt@1.0.0` commits selected hashes to Weilliptic’s Auditor applet using the configured wallet. Receipt state is explicit:

- `Submitted` means the platform accepted the signed transaction path and returned or deterministically identifies a transaction ticket; finality is still pending.
- `Finalized` requires a block height and batch identifier before the UI describes the commitment as immutable.
- `Failed` and `NotConfigured` make no external-receipt claim.

The receipt supports attribution and integrity review. It does not decide whether the user, publisher, merchant, or payment provider is legally responsible.
