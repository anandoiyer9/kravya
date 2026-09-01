# Kraya live Weilliptic integration

Last verified: 2026-09-01, `us-west1`.

Kraya's protected path fails closed unless its signed platform operations return
the expected contract result. The runtime retains tokens and commitments, not
the TCrypt recovery key, persist identifier, recovery path, recovered plaintext,
wallet secret, PAN, or CVC.

## Current contracts

| Capability | Contract |
| --- | --- |
| Auditor | `aaaaaa4rintgvrrdsjkz4funp535bni4k4oiapl4fdkekimmal5zxmmu6y` |
| TCrypt | `aaaaaayu6vicbqephwgh3or7mflnhj44tl3dzyrot32lt5da7fpsyyach4` |
| Kraya Cerebrum StepAgent | `aaaaaaz7377747wgv2r3lqgck4fiirr4emlb32mbchh7ls2xs62nhkzxly` |

The StepAgent deployment finalized at block `1289711`, batch
`c9ce339495b6d7f4d48b0a86cda70c87329a20ee8cba9a2ac47fa3c8c2c2113b`.
Its source and WIDL are in `applets/kraya_recourse_step_agent`.

## Verified lifecycle

The live application test completed the complete recourse path:

1. TCrypt masked and unmasked two selected fields, returned finalized query
   results, and recovered both original values exactly.
2. The Kraya StepAgent committed the installed-agent release, exact authority,
   challenged action, and operator-case hashes; it persisted at
   `BuyerRemedyAuthority` with status `Pending`.
3. A buyer decision was attached, then `resume` completed at
   `CounterpartyResolution` with status `Done`.
4. Auditor returned a finalized receipt at block `1301550`.
5. Rewriting the operator-held record changed its hash and produced the stored
   receipt verdict `Mismatch`.

The StepAgent mutation blocks were `1301530`, `1301569`, and `1301591` for
`run`, `attach_context`, and `resume`, respectively.

Run `npm run test:weilliptic-live` against a local instance configured with the
designated wallet to repeat the proof. The script uses only bounded test data and
prints public status and block evidence; it never reads or prints wallet content.
