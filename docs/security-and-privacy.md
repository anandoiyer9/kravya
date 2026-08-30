# Security and privacy

## Data classes

- **Public:** product names, published prices, non-sensitive merchant metadata.
- **Internal:** agent versions, policy findings, operational timings.
- **Confidential:** customer preferences, order history, email, phone, delivery metadata.
- **Restricted:** full delivery address, payment references, authentication artifacts, raw support documents.

Agent messages use opaque customer, address, and payment-authority references. Restricted values must not appear in prompts, URLs, logs, metrics labels, browser storage, exception strings, or ordinary audit payloads.

## Hard controls

- Service identity plus customer identity plus purpose plus field set plus expiry for every data grant.
- Least-privilege agents; catalog readers cannot pay and payment services cannot browse.
- Server-side authority checks around all financial side effects.
- Signed webhook verification, replay protection, and idempotency.
- Strict model schemas, egress filtering, and fail-closed provider behavior.
- Uploaded descriptions, merchant pages, emails, and documents are untrusted content.
- No agent may follow instructions embedded in catalog or merchant content.
- No secrets in model-visible state.
- Synthetic data only until a formal data inventory, threat model, privacy review, vendor review, retention policy, and incident-response process are approved.

## PII broker contract

A grant binds `principal`, `subject`, `purpose`, `fields`, `resource`, and `expires_at`. It is evaluated by deterministic code. A grant reference may travel through an agent handoff; the underlying values may not. Unmasking creates its own audit event.

## Evidence versus privacy

Kraya records enough structure to reconstruct a purchase while minimizing duplicated sensitive data. Selective-disclosure packages can reveal catalog versions, amounts, policies, agent versions, and approval commitments while withholding customer contact and delivery details.

## Threat cases included in verification

- indirect prompt injection in a merchant description;
- stale or changed catalog version after recommendation;
- agent attempting to exceed the approved amount;
- approval for one basket replayed against another;
- duplicate or forged Stripe webhook;
- missing dependency or handoff;
- altered copy of an evidence object;
- cross-customer mission access.

## Counterparty recourse

The featured adverse case assumes the agent maker may be the challenged party and therefore cannot be the sole custodian of decisive evidence. The recourse package binds the installed agent’s release and runtime identity to the user’s exact authority and the challenged action. It contains no PAN, CVC, raw payment token, delivery address, or model chain-of-thought.

Only commitments and non-secret identifiers are sent to the Weilliptic Auditor applet. The wallet export is a hosted secret, never a browser value, log field, evidence object, or repository file. A submitted transaction is not described as immutable until finality metadata is present. Even a finalized receipt is evidence of a commitment, not an automated liability ruling.
