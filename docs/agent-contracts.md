# Agent contracts

| Agent | Inputs | Output | Explicitly cannot |
| --- | --- | --- | --- |
| `mandate.interpreter@1` | Customer instruction or approved template | Typed mandate proposal | Approve or pay |
| `merchant.discovery.atelier@1` | Mandate subset, catalog capability | Versioned product offers | Read customer identity or pay |
| `merchant.discovery.foundry@1` | Mandate subset, catalog capability | Versioned product offers | Read customer identity or pay |
| `basket.composer@1` | Mandate and committed offers | Ranked basket version | Change prices or approve |
| `compatibility.verifier@1` | Basket and dimensional rules | Typed compatibility findings | Select a different SKU silently |
| `risk.policy@1` | Basket, merchant identity, mandate | Deterministic gate result | Override customer constraints |
| `authorization.gate@1` | Exact basket and customer action | Scoped authority record | Infer consent from conversation |
| `order.steward@1` | Verified payment and merchant events | Order-state transitions | Mark paid without a verified event |
| `dispute.investigator@1` | Frozen evidence graph | Findings with evidence references | Alter evidence or decide legal truth |

## Handoff envelope

```json
{
  "message_id": "msg_...",
  "mission_id": "mission_...",
  "from_agent": "basket.composer@1",
  "to_agent": "risk.policy@1",
  "schema": "kraya.agent-handoff.v1",
  "purpose": "validate_exact_basket",
  "data_grant_ref": "grant_...",
  "input_manifest_hash": "sha256:...",
  "payload_ref": "evidence_...",
  "payload_hash": "sha256:...",
  "created_at": "2026-08-12T00:00:00Z"
}
```

The database stores the structured payload for synthetic fixtures. A production deployment stores restricted bodies in separately encrypted object storage and retains only references and commitments in this envelope.
