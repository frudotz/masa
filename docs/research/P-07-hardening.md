# P-07 · Hardening

2026-12-29. MEASURED means: macOS arm64 (Apple M6), Node 24.24.0, local workerd through Miniflare, Playwright 1.66 Chromium on loopback, one full run unless a sample is given. No request went to Cloudflare. BLOCKED needs a real account, a release or a device.

## R-04 list

States: **covered** by a test that existed, **new** in P-07, **part** covered with the rest named, **BLOCKED**, **obsolete**. S, M and A cases were mapped in P-02 to P-06 and are not repeated. Names are shortened.

Files: `sec/` = `tests/security/`, `sig/` = `workers/signaling/src/`, `net/` = `packages/network/src/`, `fix/` = `packages/test-fixtures/src/`, `run/` = `apps/web/src/runtime/`.

| Case | Test | State |
|---|---|---|
| H-01 canary cards | `sec/hidden.spec.ts` "cards: no guest can find the hand…", "fleet: the ships…"; `run/runtime.test.ts` "card openings are dealer-only…" | new, covered |
| H-02 other seats and spectators | `fix/privacy.test.ts` R-05.7, R-05.8; `games/fleet/src/match.test.ts` "secrecy" | covered for projections. Online spectators do not exist: `net/session-faults.test.ts` "a visitor who came after START gets no byte" |
| H-03 host UI | `sec/hidden.spec.ts` (cards on the dealer's page are its own) | new. The dealer's storage holds all hands by design, ADR-0003 |
| H-04 seed audit | | obsolete, R-04-resolution |
| H-05 different entries to two guests | `fix/epoch.test.ts` "two entries by one host prove a clash" | covered |
| H-06 answer proven at once | | obsolete, replaced by the check at the end |
| H-07 fleet, both players | `games/fleet/src/rules.test.ts` "a layout that was never legal", "not verified when a layout is withheld", "never gives the win to a liar"; `fix/commitments.test.ts` "fleet openings bind…" | covered |
| R-01 other `p_k` after the nonce | `fix/commitments.test.ts` "one commitment, one nonce…" | covered |
| R-02 authority drops after the nonce | `run/runtime.test.ts` "restart after the draft with the die…" | covered |
| R-03 authority replaced | `fix/commitments.test.ts` "a retry after a leaver…"; `run/replay.test.ts` "two members leave…, then the dice go on" | covered |
| R-04 60,000 rolls | `packages/protocol/src/dice.test.ts`, faces and consecutive pairs, fixed inputs | new |
| X-01 payload as text | `sec/page.spec.ts` (nickname in lobby, table and result) | new. Chat does not exist |
| X-02 inline, `eval`, foreign script | `sec/page.spec.ts` "the built page has no inline script…"; `apps/web/e2e/shell.spec.ts` | new, covered |
| X-03 invite secret | `sec/page.spec.ts` "an invite is in no address…"; `apps/web/e2e/flows.spec.ts` | new, covered |
| X-04 foreign origin POST | `sig/room.test.ts` S-03; `sig/abuse.test.ts` "spaces in ALLOWED_ORIGINS…" | covered |
| X-05 origin serves only this app | | BLOCKED: release check, no deploy |
| D-01 garbage | `sec/input.test.ts`, `sig/input.test.ts`; `sig/room.test.ts` "malformed…", "closes the socket on oversized…"; `fix/wire.test.ts` | new, covered. "Memory stable" was not measured |
| D-02 slow peer | `net/transport.test.ts` "hold back what the other side does not read", "keeps a bounded queue…" | covered with a fake channel |
| D-03 flood | `sig/room.test.ts` "a flood closes the sender only…"; `sig/abuse.test.ts`; `sig/share.test.ts` | covered |
| D-04, D-05 TURN credentials | | obsolete, no TURN (ADR-0007). Replaced by `sig/relay.test.ts` "a removed seat cannot relay…", "the kill switch stops the relay…" and `sig/abuse.test.ts` |
| D-06 70, 85, 95% | `sig/ledger.test.ts`, `sig/relay.test.ts` "quota exhaustion" | covered |
| D-07 1027 and Durable Object errors | `sec/quota.test.ts`, `sec/quota.spec.ts` | new. The platform's own answer is BLOCKED |
| P-01 relay only, relay closed | `sec/quota.spec.ts` "relay only without a relay…" | new: no `RTCPeerConnection` is made |
| P-02 no address with relay only | same test: no description or candidate is sent | new |
| P-03 logs of a match | `sig/room.test.ts` "nothing secret is stored, attached or logged…"; `net/session.test.ts` "nothing secret reaches the console…" | covered locally. Logs of Cloudflare: BLOCKED; `observability` is off |
| P-04 relay cannot read the game | `net/session.test.ts`, same test; `net/transport.test.ts` "relay records" | covered |
| C-01 planted finding | `sec/supply.test.ts`: secret, outdated lockfile | part. Audit and licence checks ran clean but have no planted finding (needs the registry) |
| C-02 fork PR | `sec/supply.test.ts` "no workflow gives…" | new, from the workflow text. A real fork PR: BLOCKED |
| C-03 deployed files against the manifest | | BLOCKED: no deploy |

## Defects fixed

1. **Owner points counted as a guest share.** Points used as the owner stayed on the seat after the room passed on, so a former owner could be cut off early. Fixed in `room.ts` and `state.ts`, no additional write. Test: `sig/share.test.ts` "what a seat used as the owner…".
2. **Wrong reset time (low).** After a bare 1027 on resume, a device with a date in the past got a reset time in the past, so every press of "retry" sent a request. Fixed in `packages/lobby/src/room.ts`. Test: `sec/quota.test.ts` "error 1027 names the next reset…".

Both tests fail without their fix.

## Open

| Severity | Finding | Proposal |
|---|---|---|
| Low to medium | If a 1027 answer has no CORS headers, the page says "Oda servisine ulaşılamadı" and names neither quota nor time, against ADR-0007. MEASURED with such an answer; ASSUMED that the real one is like this. Only if site and service have different origins | The text now mentions the daily limit. Naming the time needs one origin for both |
| Low | `frame-ancestors` cannot be set in a `<meta>` policy, so another site can frame the page (known, R-04 threat model) | `_headers` where the host supports it. GitHub Pages does not |

## Quota drill

MEASURED, `sec/quota.test.ts`: 2 seats, fake clock over 15 h, bounds that the test enforces.

| State | Requests per page | New room |
|---|---|---|
| 1027, readable | at most 1 | `quota` with time |
| 1027 unreadable, no service | at most 11 in the first hour, then 0 | `unreachable` |
| Durable Objects throw | same | `unavailable` |
| Durable Objects cannot write | same | `quota` (count unknown) |
| Room budget closed, or no answer from it | at most 1 | `quota` |
| Relay budget closed | relayed match: at most 4 frames and 20 messages from both, then 0 | direct matches start |

In each of the first five states a running direct match reached its result. No new message, request or row was added, so the cost model is unchanged.

## Limits of this evidence

- Hidden information: the observer's frames, IndexedDB, web storage, page and console were searched for lists and single ids of the rival's cards, the digest of its view, and all salts the dealer holds. The same search finds the hand at the dealer and at its owner. Card ids up to 20 look like other small numbers and count only as a group of three or more.
- Chromium only. Other engines skip these specs. No real device.
- After the end of a fleet match both layouts are opened by design.

## Commands

| Command | Result |
|---|---|
| `corepack pnpm check` | passed |
| `corepack pnpm test` | 881 passed, 1 skipped, 33 s |
| `corepack pnpm build`, `check:bundle` | passed, 128,253 B of 350 KiB |
| `playwright test --project=chromium` | 83 passed, 43 s |
| New Vitest files alone | 19 passed, 8 s |
| `check:audit`, `check:licenses`, `check:secrets` | no finding |
