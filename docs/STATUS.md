# Status

Phase 1, wave 1, started 2026-12-28 under the binding zero-cost constraint (master plan section 0, ADR-0007).

| Work | State |
|---|---|
| Phase 0 | complete, `docs/PHASE-0-REPORT.md` |
| P-01 monorepo and CI | merged; check, 62 tests, build, bundle and three browser engines re-run by the orchestrator; 10 planted violations rejected. GitHub Actions enabled on 2026-12-28 after the owner made the repository public and approved it |
| P-02 SDK, engine, protocol | in progress |
| P-05 UI shell and design system | in progress |
| P-10 visual identity | requested by the owner on 2026-12-28; starts after P-05 is merged, three directions first |
| R-07 WebSocket Relay and budget guard | merged; 12/12 tests re-run by the orchestrator, constants corrected in ADR-0007 |
| R-08 manual connection | merged; ADR-0008 amended after a re-run found that a stock Firefox guest gives up in 5 to 11 s. Default browser settings failed between two contexts on this Mac, so real phones are the release gate |
| G1 real network test | link approved by the owner; needs the owner's devices |

The owner confirmed that the Cloudflare account is on Workers Free (2026-12-28). A deploy still needs explicit approval.

Local Firefox on macOS needs a disposable HOME, see `docs/research/R-03-addendum.md`.
