# Status

Phase 1, wave 1, started 2026-12-28 under the binding zero-cost constraint (master plan section 0, ADR-0007).

| Work | State |
|---|---|
| Phase 0 | complete, `docs/PHASE-0-REPORT.md` |
| P-01 monorepo and CI | merged; check, 62 tests, build, bundle and three browser engines re-run by the orchestrator; 10 planted violations rejected. GitHub Actions never executed: jobs stay off until the owner verifies that overage billing is blocked and sets `MASA_ACTIONS_ZERO_COST=verified` |
| P-02 SDK, engine, protocol | in progress |
| P-05 UI shell and design system | in progress |
| R-07 WebSocket Relay and budget guard | merged; 12/12 tests re-run by the orchestrator, constants corrected in ADR-0007 |
| R-08 manual connection | in progress |
| G1 real network test | blocked: owner's approval for a temporary public link, and devices |

Before any deploy: the owner confirms that the Cloudflare account is on Workers Free.

Local Firefox on macOS needs a disposable HOME, see `docs/research/R-03-addendum.md`.
