# Status

Phase 1, wave 2; started 2026-12-28 under the binding zero-cost constraint (master plan section 0, ADR-0007).

| Work | State |
|---|---|
| Phase 0 | complete, `docs/PHASE-0-REPORT.md` |
| P-01 monorepo and CI | merged; check, 62 tests, build, bundle and three browser engines re-run by the orchestrator; 10 planted violations rejected. GitHub Actions enabled on 2026-12-28 after the owner made the repository public and approved it |
| P-02 SDK, engine, protocol | merged after two independent reviews (`docs/research/P-02-review.md`); 145 tests and three browser engines pass |
| P-03 room service | merged after three review rounds; 280 tests on local workerd, nothing deployed. Real Cloudflare behaviour stays BLOCKED until the first approved deploy |
| P-04 transport and recovery | PR #7; all 14 findings of the independent review fixed, 600 tests pass; second look at the fixes running. Loopback only, real networks wait for G1 |
| G-02, G-03 draughts and chess rules | merged (rules only, no UI, bot or clock); perft and an independent capture search agree |
| G-01 race game | the merged invented rules were rejected by the owner; being replaced with classic Kızma Birader rules |
| G-04 hidden fleet | secrecy and check reviewed, no code defect found; grid and ships change to classic Amiral Battı before the merge (PR #10) |
| G-05 colour cards | proposal "Kemer" dropped; classic colour-card rules in progress |
| P-05 UI shell and design system | merged; the connection behind it is still a fake adapter. CI browser jobs now use the pinned Playwright image |
| P-10 visual identity | second round running: a theme for the general pages and a design per game that follows its classic board; the first three directions are reference only |
| R-07 WebSocket Relay and budget guard | merged; 12/12 tests re-run by the orchestrator, constants corrected in ADR-0007 |
| R-08 manual connection | merged; ADR-0008 amended after a re-run found that a stock Firefox guest gives up in 5 to 11 s. Default browser settings failed between two contexts on this Mac, so real phones are the release gate |
| G1 real network test | link approved by the owner; needs the owner's devices |

The owner confirmed that the Cloudflare account is on Workers Free (2026-12-28). A deploy still needs explicit approval.

Local Firefox on macOS needs a disposable HOME, see `docs/research/R-03-addendum.md`.
