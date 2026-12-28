# R-03 addendum: Firefox is not blocked

2026-12-28, orchestrator check. The Firefox launch error comes from the profile lookup under the macOS home folder, not from the application. Starting it with a disposable `HOME` and `CFFIXED_USER_HOME` works, as R-02 and R-05 already do.

MEASURED: `npm run check` 0 errors, `npm run measure:bundles` same sizes as the report, full Playwright suite **15/15 PASS** (5 each on Chromium 161, Firefox 162, WebKit 27.2). Read every "BLOCKED" in the report's Firefox column as PASS. LCP and latency were not repeated.

Phase 1 changes to this package's advice:
- Hosting: Cloudflare now recommends Workers static assets over Pages for new projects (R-01), so the history-routing fallback should target that.
- Invite link: use `/j#<roomId>.<secret>`. It keeps history routing from R-03 and keeps both values out of server requests, as R-04 needs. The `/#/j/...` form in ADR-0004 is dropped.
- The viewport test takes about 33 s per engine and runs serially. CI should run the three engines as parallel jobs.
