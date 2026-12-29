# Q-02a board games: race, backgammon, chess, checkers, fleet

Date: 2026-12-29. Branch `fix/Q-02a-board-games` from `f24d270`.
Environment for every MEASURED number: Apple M6, macOS 27.2.1, Node 24.24.0, local build.

## Defects found and fixed

| Severity | Defect | Fix, proof |
| --- | --- | --- |
| High | The chess and checkers bots cut a move off after some answers, then added tie noise to the partial score, so a half-searched move could beat the best one. MEASURED on 600 random positions per game: chess chose a worse move 131 times (123 by 90 centipawns or more), checkers 168 times (none by 5 points or more). After the fix: 0 and 0. | `runtime/search.ts`; `search.test.ts` failed first |
| Medium | Checkers: of two equal capture chains from one piece to one square, only the first could be played, although the rules let the player choose. | `games/checkers/ways.ts`; `ways.test.ts` and `e2e/checkers-chains.spec.ts` |
| Low | Chess, checkers and race: during your own move or roll the turn line named you in the third person, on screen and to screen readers. | `e2e/turn-wording.spec.ts` failed first |
| Low | Chess: a promoted pawn was listed as captured. | `games/chess/material.test.ts` failed first |
| Low | Chess: any piece moving to the en passant square was announced as capturing. | same file |

No engine rule defect was found.

## Open, all low

Fixed by the orchestrator while merging: the fleet document, the resign text and the test helper.
The first chess item stays open and does not block the release.

- Chess: the table claims a draw only on the current position. The engine also accepts a claim that
  declares the intended move (`docs/rules/chess.md`), but the interface cannot send it.
- Chess: the move list was empty after a reload or "continue". Fixed in `fix/Q-03-small`: online from the
  replayed match, on one device from the stored record. A match on one device that was saved before the
  fix still lists no moves made before it was restored, and numbers from 1.
- `docs/rules/fleet.md:283` promises R to turn, Escape to cancel and a field for a cell name. None
  exists. Ships can still be turned by keyboard (Enter on the chosen ship).
- Shared text, `packages/i18n/src/tr.ts:150`: the resign dialog says the match counts as lost, also
  where it does not (fleet before both fleets are placed gives no result; chess against a bare king
  is a draw). Proposed: say so only where it is true.
- Test tooling only, `apps/web/e2e/matches.ts` `FLEET_OFFERS`: on narrow screens `playFleet` cannot
  finish a match, because the fire button is not inside the sea that `:not(:has(...))` looks in.
  Proposed:

  ```diff
  -'... [data-testid="target-sea"]:not(:has([data-testid="fleet-fire"])) [data-cell]'
  +'... [data-testid="screen-table"]:not(:has([data-testid="fleet-fire"])) [data-testid="target-sea"] [data-cell]'
  ```

## Rules and the tests that cover them

Files are in `games/<game>/src`. Test names are shortened.

| Rule | Test |
| --- | --- |
| **Chess** movement, pins, check | `perft.test.ts` |
| Castling; not out of, through or into check; rights | rules: "castles both ways", "does not castle out of…", "loses the right…" |
| En passant, also when it would expose the king | rules: "takes en passant only…", "keeps no en passant square…" |
| Promotion | rules: "requires a promotion piece" |
| Checkmate, stalemate, insufficient material | rules: "ends in checkmate", "ends in stalemate", the dead-position table |
| Threefold claim, declared move, fivefold | rules: "lets the player to move claim…", "lets a claim declare…", "fifth occurrence" |
| 50-move claim, 75-move rule, mate first | rules: "fifty-move claim at 100 plies", "at 150 plies, unless that move mates" |
| Resign, bare king, draw offer | rules: "resigns out of turn…", "offers and accepts a draw" |
| **Checkers** steps, captures, king flight, no 180° turn | rules: movement block, federation examples 1–10 |
| Compulsory maximum capture, no priority, free choice | examples 1, 2, 8, 9, 10; `oracle.test.ts`; `e2e/checkers-chains` |
| Promotion at the end of the move | examples 5, 6, 7 |
| Blocked or captured out loses | rules: "taking the last piece", "opponent is blocked" |
| One each, repetition, 32 quiet moves, offers | rules: ending block |
| **Backgammon** opening roll and ties | rules; options: "a series of tied openings" |
| Both dice, else the higher; doubles | rules table: "both dice…", "larger of two…", "double plays as many…" |
| Hit, bar entry first, blocked turn | rules table; "passes a blocked turn" |
| Bearing off, exact and with a larger die | rules table: "exact and oversized…", "bar prevents…" |
| Mars 2 and 3, targets 1/3/5, roll limit | `options.test.ts` |
| Whole turn generator | rules: "agrees with a separate exhaustive generator" |
| **Race** leaving the yard, one or three tries | rules vectors 1–6 |
| Hits, safe cells, passing, exact home entry | rules vectors 7–13; hit option 7b |
| Three sixes | rules vectors 14–16 |
| Finish, resignation, removal, round limit | rules 17–22; match: "never runs past the round limit" |
| Blocks of two | `options.test.ts`, `rules.test.ts` |
| **Fleet** placement, touching, answers | rules: grid block |
| Turn order, both `hit` values, equal rounds | rules: play block |
| Cheating: false answer, wrong or withheld layout | rules: "check after the match" block |
| Secrecy | match: secrecy block |

## Simulations (MEASURED)

A temporary harness (not committed) played seeded random matches through the engine `Authority`,
choosing from the client's `legal()` list, in 4 parallel processes. Checked per match: no
exception, it ends, a legal action or automatic pass at every step, result consistent with the final
state, full replay, resume from the 25th entry, and every seat's and a spectator's projected view.

| Game | Matches | Combinations | Longest, entries | Failures |
| --- | --- | --- | --- | --- |
| Race | 8016 | 8 option sets × 2, 3, 4 seats × 334 | 1299 | 0 |
| Backgammon | 6000 | 6 option sets × 1000 | 2402 | 0 |
| Fleet | 2000 | 2 option sets × 1000, about 1 in 5 with a liar | 404 | 0 (see below) |
| Chess | 1000 | no options | 694 | 0 |
| Checkers | 1000 | no options | 151 | 0 |

Six fleet matches (3 seeds, both options) tripped the harness, which expected "confirmed". In all a
player resigned before both fleets were placed, and "no result" is the rule. In no match where a
player lied did that player win.

## Bots (MEASURED)

All seats played by the app's bots; in chess and checkers half of one seat's moves were random.
Every answer was legal. Times are for `botMove` in Node on an idle machine.

| Game | Matches | Answers | Median ms | Max ms | Immediate wins taken |
| --- | --- | --- | --- | --- | --- |
| Race | 100 | 82033 | <0.001 | 0.1 | 100 of 100 |
| Backgammon | 100 | 10331 | <0.001 | 0.8 | 100 of 100 |
| Chess | 30 | 2167 | 5.4 | 43.8 | 29 of 29 |
| Checkers | 100 | 6572 | 0.25 | 1.4 | not counted |
| Fleet | 100 | 15112 | 0.005 | 1.0 | not applicable |

Mate in one, a free queen, not hanging the queen and not stepping into a capture are now tests
(`runtime/bot-blunders.test.ts`). The chess and checkers bots still look only two plies ahead, so
they miss longer tactics.

## Built app in the browser (MEASURED)

A temporary spec ran 5 games × 360×640, 390×844, 1280×800 × Chromium and WebKit (30 runs): rules
sheet, reload mid-match, home and "continue", a whole match against bots, "play again", draw offer
(chess, checkers), resign. All passed after correcting the script. No page errors, console errors or
unhandled rejections. The WebKit run was repeated without screenshots, because taking them raised
content security policy messages. Chromium screenshots were read by eye: no overflow, covered
controls, untranslated text or wrong winner text; the third-person turn line above was found there.
Every option value is played to the end by the existing `matches.spec.ts`.

## Checks (MEASURED)

| Command | Result |
| --- | --- |
| `corepack pnpm check` | pass |
| `corepack pnpm test` | 117 files; 1396 passed, 1 skipped |
| `corepack pnpm build`, `check:bundle` | pass |
| `playwright test apps/web/e2e --project=chromium --project=webkit` | 275 passed, 17 skipped |

## Not tested

- BLOCKED: real phones and tablets, touch, and bot speed on them. Desktop engines are not device evidence.
- BLOCKED: Firefox, which is not installed on this machine.
- Online play between devices (another work package).
- Screen reader output by ear.
- Not reached by the random matches, covered only by unit tests: race round limit and seat removal,
  backgammon roll limit, chess fivefold and 75-move endings and claims with a declared move.
