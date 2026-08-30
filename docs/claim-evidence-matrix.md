# Claim and evidence matrix

| Claim | Required evidence | Initial status |
| --- | --- | --- |
| Workflow state is durable | D1 rows survive request boundaries and reloads | To verify |
| Agents communicate through typed handoffs | Persisted message envelopes and schema validation | To verify |
| Basket is computed | Catalog snapshots plus deterministic selection and arithmetic | To verify |
| Human approval is exact | Basket hash, amount, expiry, customer action | To verify |
| Payment is real | Stripe test object plus verified webhook | Blocked until test credentials exist |
| SPT is real | Entitled Stripe account, granted token, PaymentIntent, events | Must not claim without private-preview access |
| Model interpretation is real | Responses API ID, model, prompt/schema versions, validated output | Blocked until API credentials exist |
| Evidence detects mutation | Non-mutating altered-copy verification test | To verify |
| Installed-agent action is attributable | Publisher, version, release hash, runtime instance, action hash | Implemented in the recourse package |
| Authority violation is testable | Exact approval plus basket, amount, seller, expiry, use count, and challenged action | Implemented in `unauthorized_payment_reuse` |
| Receipt transaction was submitted | Wallet address, subject hash, and deterministic transaction ticket | Implemented; shown as pending until finality |
| Hash commitment is independently finalized | Weilliptic block height, batch ID, transaction index, and matching subject hash | Claim only when receipt state is `Finalized` |
| Receipt proves catalog truth | No receipt can establish source truth by itself | Must never claim |

Update this file only from executable evidence. A green UI badge is not evidence by itself.
