# ADR-0001: Stack and hosting

Status: Accepted for Phase 1 by owner mandate (hosting options, 2026-12-28). Date: 2026-12-28. Evidence: R-01, R-03 and its addendum.

## Decision
- TypeScript strict, Svelte 5, Vite 8, pnpm workspaces, Vitest, fast-check, Playwright. Exact pins and a lockfile.
- **TypeScript 6.0.3, not 7.1.2.** With 7.1.2, svelte-check 4.8.2 fails out of the box (MEASURED) and typescript-eslint 8.77 does not accept it (SOURCED). Revisit when both support it.
- History routing with a build-time `base`. Invite links are `/j#<roomId>.<secret>`; the fragment is read first and then removed from the address bar.
- Static hosting on **Cloudflare Workers static assets**, in place of the plan's Cloudflare Pages. Cloudflare recommends it for new projects (SOURCED). The signaling Worker stays a separate deployment.
- Cloudflare Pages is an equal alternative. GitHub Pages is a tested build target and mirror with limits: no response headers, deep links return 404 with the app shell, commercial use is prohibited, and a private repository needs a paid plan (SOURCED).
- Asset requests must not invoke a Worker: no `run_worker_first` on asset paths, API on its own host name. All free addresses; no domain is bought.
- The service worker caches the shell only, never the API, and updates only when the user agrees.

## Evidence
First route 29.8 KiB gzip JavaScript against a 180 KiB budget; checkers chunk 4.3 KiB against 150 KiB; LCP p95 836 ms and event timing p95 24 ms in a throttled lab (n = 12 and 15). 15/15 Playwright tests on three engines. Real phones and screen readers: BLOCKED.

## Consequences
- At 320 px an 8x8 board has 37.75 px cells, below the 44 px ideal. Select, then confirm by tapping the target, with cancel, is mandatory.
- Stockfish is GPL-3.0. A chess bot, if any, is our own code or a separate optional download with its licence obligations met.

## Rejected
Hash routing (collides with fragment secrets and skip links), a framework-free UI (saves about 28 KiB, costs structure), TypeScript 7 today.
