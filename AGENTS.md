# Agent rules

Spec: `docs/MASTER_PLAN.md`. Live state: `docs/STATUS.md`. Decisions: `docs/DECISIONS.md`, `docs/adr/`.

## Hard limits
- No production or preview deploys, no paid services, no `wrangler login`/remote mode, no pushes, PRs or repo visibility changes unless the owner approved them.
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
