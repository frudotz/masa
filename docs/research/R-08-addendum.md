# R-08 addendum: orchestrator re-run

MEASURED, 2026-12-28, clean clone of `ae5e5c3`, same Mac. `npm test`, `npm run sizes`, `npm run faults` and `npm run udp-fault` reproduced the report. `npm run bench` ran while the two fault scripts were running and gave 29 PASS and 16 FAIL (report: 28 and 12).

## What differed

One default-settings baseline connected this time: Firefox, two players, STUN on. That let its five delay cells run, and all five failed:

| Answer applied after | Guest state before the answer | Guest first reached `failed` | Result |
| --- | --- | --- | --- |
| 5 s | `checking` | 11.1 s | FAIL |
| 15, 30, 60, 120 s | `failed` | 11.1 s | FAIL |

Without STUN, default Firefox guests reached `failed` after about 5 s, as in the report.

## Meaning

- The report's "every viable delayed answer worked through 120 s" holds for the lab settings only (20 of 20 again). It is not evidence for stock browsers.
- A stock Firefox guest can give up before a person could return a code. The 5 s cell also failed, and its baseline passes only sometimes, so part of these failures may be reachability on this Mac and not delay. Sample size is one room per cell.
- ASSUMED, to be tested first in P-09: the guest answers an offer whose candidates are held back, so its ICE agent has nothing to fail on, and adds them once the user confirms that the host entered the answer. If that does not work in stock browsers, the manual mode needs another exchange order or stays experimental.
