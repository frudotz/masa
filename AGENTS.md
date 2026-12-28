# Agent rules

Spec: `docs/MASTER_PLAN.md`. Live state: `docs/STATUS.md`. Decisions: `docs/DECISIONS.md`, `docs/adr/`.

## Zero cost (binding, overrides everything else)

- Monthly running cost is exactly 0. Only GitHub Pages, Cloudflare Pages, Workers static assets, Workers Free and Cloudflare services usable on the free plan.
- Forbidden, even as an option: Workers Paid, TURN or SFU services, VPS, paid databases, SaaS or APIs, anything that needs a payment method and can bill for overuse, automatic upgrades, a mandatory paid domain, a personal device that must stay on.
- Work runs in the browser. The server does rooms, signaling, session checks, minimal metadata and the quota-capped relay, nothing else.
- No polling, heartbeats, timers or storage writes in a Durable Object without a measured reason. Every new request, message or row is counted in `experiments/r06-cost/model.mjs`.
- When quota runs out, features stop; nothing upgrades. See ADR-0007.

## Hard limits

- No production or preview deploys, no `wrangler login`/remote mode and no repo visibility changes unless the owner approved them. The owner approved commits, pushes, PRs and merges in this repository on 2026-12-28; only the orchestrator pushes and merges.
- Masa is AGPL-3.0-only with an attribution term in `NOTICE.md`. Never remove either; keep dependencies compatible.
- No secrets, tokens, SDP, ICE candidates or IP addresses in commits, logs or reports.
- Never delete or revert files outside your package's allowed paths.
- Do not copy names, boards, card designs, text or assets of commercial games.

## Evidence

- Label every claim: MEASURED (command + environment + sample size), SOURCED (official URL + access date) or ASSUMED.
- What could not be tested is BLOCKED, with the reason. Emulators, simulators and Playwright WebKit are not real-device evidence.
- Never invent a number. A failing test is reported as failing.

## Phase 0

- Code lives only in `experiments/<id>/`, each a standalone package with its own exact-pinned `package.json` and `package-lock.json` (npm, Node 24). It is throwaway; Phase 1 may borrow from it.
- One owner per path. Shared docs (`STATUS`, `DECISIONS`, `adr/`) are written by the orchestrator, except where a task assigns a specific file.
- Conventional commits, small, on the package branch. Integration branch: `phase-0/integration`.

## Style

- TypeScript strict, ESM. Code, identifiers and ADRs in English; owner-facing reports in Turkish.

## Phase 1

- Keep the product in `apps/`, `packages/`, `workers/`, and `games/`. Use the Node 24 patch in `.node-version` and the Corepack-pinned pnpm at the root. Use exact external dependency pins, `workspace:*` for internal dependencies, and one product lockfile. Keep `experiments/` outside the workspace.
- Run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, and `pnpm build`. Run `pnpm test:e2e` for browser-facing changes and `pnpm check:bundle` after building. Prefix commands with `corepack` if there is no pnpm shim.
- Keep game SDK and engine TypeScript-only, with no DOM, networking, framework, Cloudflare, ambient platform dependencies, `Date`, or `Math.random`. Keep game-to-game imports out of product code. Use explicit imports for game modules.
- Name Wrangler configurations `wrangler*.toml`, `wrangler*.json` or `wrangler*.jsonc` in the root or a product directory. Run `scripts/check-zero-cost`. Maintain its fail-closed allowlist and rejection fixtures together. Approving a cron entry requires a documented measurement.
- Use Linux standard GitHub-hosted runners only. Pin Actions to verified full commit SHAs. Before enabling CI, the owner must verify that Actions usage beyond the included allowance is blocked. Keep any cache limit within its included allowance.
- Use small conventional commits on the assigned package branch. Document API/IDL changes for architecture and security review.
