# Phase 0 work packages

| ID | Paths | Accept when |
|---|---|---|
| R-01 | `docs/research/R-01-hosting-quota-license.md` | Every quota, price and hard-cap claim has an official URL and access date; package candidates have version, licence, maintenance |
| R-02 | `experiments/r02-webrtc/`, `docs/research/R-02-webrtc.md` | 2-4 peers over local signaling, direct and relay-only, disconnect/recovery, browser matrix, raw results |
| R-03 | `experiments/r03-ui/`, `docs/research/R-03-ui.md` | Svelte/Vite bundle numbers, routing on root and subpath, mobile baseline |
| R-04 | `docs/research/R-04-threat-model.md`, `docs/adr/0002`, `0003` | Trust modes, migration boundary, threats mapped to controls and tests |
| R-05 | `experiments/r05-engine/`, `docs/research/R-05-engine.md` | Pure reducer, replay, projection, hash, property tests >= 1000 runs per invariant |
| R-06 | `docs/research/R-06-cost-model.md` | Model fed by R-01 limits and R-02 measured counts; decision gate |

R-06 depends on R-01 and R-02. The rest are independent.
