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
| Hash chain is independently witnessed | External receipt or WORM custody | Not implemented; must not claim |
| Receipt proves catalog truth | No receipt can establish source truth by itself | Must never claim |

Update this file only from executable evidence. A green UI badge is not evidence by itself.
