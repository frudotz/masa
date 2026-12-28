# Status

Phase 0 running.

| Package | State | Evidence |
|---|---|---|
| R-01 | merged | key quota facts re-read independently |
| R-02 | merged | `npm ci && npm test` re-run by the orchestrator: 6/6. Matrix 19/32 PASS as reported. Stock-setting direct P2P not proven, see addendum |
| R-04 | merged, ADRs 0002-0004 Proposed, independent review running | epoch model re-run with a new seed: 200,000 runs, 0 violations; 4/4 broken variants caught |
| R-06 | done | `experiments/r06-cost/model.mjs` |
| R-05 | merged | 22 tests, typecheck, mutation check and cross-engine hashes re-run by the orchestrator |
| R-03 | in progress | - |
