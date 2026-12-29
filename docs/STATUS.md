# Status

Phase 1, wave 2; started 2026-12-28 under the binding zero-cost constraint (master plan section 0, ADR-0007).

| Work | State |
|---|---|
| Phase 0 | complete, `docs/PHASE-0-REPORT.md` |
| P-01 monorepo and CI | merged; check, 62 tests, build, bundle and three browser engines re-run by the orchestrator; 10 planted violations rejected. GitHub Actions enabled on 2026-12-28 after the owner made the repository public and approved it |
| P-02 SDK, engine, protocol | merged after two independent reviews (`docs/research/P-02-review.md`); 145 tests and three browser engines pass |
| P-03 room service | merged after three review rounds; 280 tests on local workerd, nothing deployed. Real Cloudflare behaviour stays BLOCKED until the first approved deploy |
| P-04 transport and recovery | merged after three review rounds; 744 tests. Follow-ups on seats, rosters and offers after a rejoin merged (176 lobby and network tests). Loopback only, real networks wait for G1 |
| P-06 game runtime | merged; all five games locally, against bots and online. The review found seven defects, all fixed with regression tests; 603 tests. A relayed race of 4 takes 13 to 14 leases. |
| P-09 manual connection | merged as an experimental mode after an independent review. With default settings and STUN off no browser connected; real phones and WebKit are BLOCKED |
| G-02, G-03 draughts and chess rules | merged (rules only, no UI, bot or clock); perft and an independent capture search agree |
| G-01 Kızma Birader | classic rules and bot replace the invented race; merged, 71 tests |
| G-04 Amiral Battı | classic grid, 93 tests, two independent reviews of secrecy and verdict; merged |
| G-05 colour cards | classic rules and bot done, 26 tests; read in full by the orchestrator; merged |
| P-05 UI shell and design system | merged; its look was replaced by P-10 |
| P-10 visual identity | approved by the owner on 2026-12-28; merged: all screens, all five games playable against bots, sounds (off by default, not yet judged by ear) and rules pages |
| P-06c interface on real rooms | merged; create, join by link or code, knock, whole match, rematch, change of game, reload. The review found five defects, all fixed. Local service only; real phones and networks are not tested |
| P-06b card match without a lost guest | merged after an independent review; no way to break trust or hidden hands found. Two seats lost at once still end the match after 120 s |
| P-08 installable and offline | merged; recovery from a broken release, kill switch and offline play of all five games tested on built versions in three engines. Real devices and production headers are BLOCKED |
| P-07 security and quota drill | merged; found on the way: WebKit pages opened during the first activation never stored the games offline (fixed) |
| P-11 room chat | merged; real phones not tested |
| G-06 Tavla | merged: rules, bot and table; the owner has seen the screenshots but not commented yet |
| G-07 Okey | merged: rules, bot and table, online with bots in the empty chairs; the independent security review found two ways for a modified dealer to cheat, both closed (ADR-0002, sections 1 and 5b); the owner's answer on house rules, look and leaving players is open |
| G-08 101 Okey | merged (PR #34, CI green). Fixed on the way: a resignation between two hands by the leader stopped the match |
| G-10 Pişti | merged: rules, bot, partners and table; look and house rules wait for the owner |
| G-10 Batak | merged (PR #33, CI green) |
| G-09 Mahjong | dropped by the owner on 2026-12-29: Turkish friend groups do not play it. Games for later versions: `docs/backlog/later.md` |
| R1 Release preparation | ready on 2026-12-29: Q-02, S-01 and the deploy runbook with a local rehearsal are merged (PR #38, all checks green on `24c0adf`). Waits for the owner: approval of the deploy, Cloudflare login, test on two phones |
| Q-02 check of the ten games | done on 2026-12-29 in three parts (`docs/qa/Q-02a-board-games.md`, `Q-02b-card-games.md`, `Q-02c-online.md`): about 54,000 simulated matches, 15 defects fixed with tests. The worst: the fifth and sixth player were always refused, a knock without an answer never ended, and the chess and checkers bots chose half-examined moves. The small items left over are fixed too; only claiming a chess draw by announcing the next move is missing. CI then showed that a rematch over the relay could be given up after 15 s while messages were still held back (now 75 s, and the button says so) |
| S-01 security review | done on 2026-12-29 in four parts: room service (Codex), client and fair play, credentials and quota abuse (Claude), dependencies, history and CI (orchestrator). Reports `docs/qa/S-01*.md`. 16 defects fixed with tests, no way found to take a seat or read another hand beyond what ADR-0002 accepts. Real Cloudflare behaviour and real phones stay BLOCKED until the first approved deploy |
| P-12 Rule options | merged with PR #35: Batak, Pişti, Okey, 101 Okey, Kızma Birader and Amiral Battı ask for confirmed house rules in the room. Two independent reviews, all findings fixed; saves from before the options are not read, because nothing was ever deployed. PR #36 added Tavla matches to 3 or 5, triple mars, two-pawn blocks, stacked draw cards, Okey colours and rising 101 (written by Codex, reviewed by the orchestrator; 11 of 11 checks green on `58341c0`). PR #37 added partners to 101 Okey (written by a Claude Sonnet agent, reviewed by the orchestrator; 12 of 12 checks green on `6199325`); a second review by Codex follows. Its CI runs also showed that a resignation given while a reloaded table was still opening got lost (fixed). Large ones left: jumping in, chess clock |
| Q-01 independent QA | done, no blocking finding; small findings fixed (`docs/qa/Q-01-report.md`) |
| R-07 WebSocket Relay and budget guard | merged; 12/12 tests re-run by the orchestrator, constants corrected in ADR-0007 |
| R-08 manual connection | merged; ADR-0008 amended after a re-run found that a stock Firefox guest gives up in 5 to 11 s. Default browser settings failed between two contexts on this Mac, so real phones are the release gate |
| G1 real network test | link approved by the owner; needs the owner's devices |

The owner confirmed that the Cloudflare account is on Workers Free (2026-12-28). A deploy still needs explicit approval.

Local Firefox on macOS needs a disposable HOME, see `docs/research/R-03-addendum.md`.

Open test question: Firefox on the CI runner has twice failed for a reason not found: once a click that removes a player had no effect within 5 s (2026-12-28), once `load` never came for a page that was drawn completely (2026-12-29, run 52451139437). The second came back on 2026-12-29 (run 52551450955): the browser never left the page before, so the request for the new page got no answer. Not reproduced in 2,716 navigations on Firefox. The service worker now opens its stored page after 5 s without an answer, which helps on weak networks and may be the cause. If one returns, look into it before merging. Two Okey tests that failed on Firefox on 2026-12-29 are explained and fixed in #36: the test clock ran out before the game's files had loaded (reproduced with delayed files).
