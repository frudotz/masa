# Q-02b · Card and tile games

**MEASURED** 2026-12-29, Darwin arm64, Node 24.24.0, pnpm 11.29.1. Temporary scripts ran the actual game modules with seeded Fisher–Yates deals, legal random decisions and bots. Each seed started at `7919 * (index + 1) + seats` with a 32-bit LCG. Okey sampled ordinary discards directly after the first round, so most hands exhausted the pile. 101 preferred available table moves.

**MEASURED** `node /tmp/q2.mjs GAME 1000` for Okey, Batak and Pişti, `node /tmp/q2b.mjs color-cards 1000` and `node /tmp/q2b.mjs okey-101 COUNT OFFSET` with 334/0, 334/334 and 332/668. All 36,000 matches ended. Each of 46,964,020 decisions was accepted and preserved every physical ID exactly once. Independent arithmetic on hand outcomes, heaps, tricks and remaining cards agreed with scores. Replaying each full event log from its initial state reproduced the final state. This checks game reducers, not network transport.

**MEASURED** Bot columns use a separate `corepack pnpm exec vitest run apps/web/src/runtime/q2bot.test.mjs` temporary run, one all-bot match per combination under concurrent desktop load. All decisions were accepted. Times in ms measure synchronous `botMove`, including deals, excluding worker messaging and animation.

| Game | Combinations | Matches | Bot calls | Median | Max |
| --- | --- | ---: | ---: | ---: | ---: |
| Okey | 10/20 × colour off/on | 4,000 | 1,236 | 3.232 | 120.936 |
| 101 | solo/pairs × 3/5/9 × rising off/on | 12,000 | 3,476 | 0.025 | 59.632 |
| Batak | auction/pairs/spades × 5/11 | 6,000 | 2,764 | 0.010 | 0.451 |
| Pişti | 2/4 seats × 101/151 | 4,000 | 1,613 | 0.003 | 18.001 |
| Colour cards | 2–6 seats × stack off/on | 10,000 | 724 | 0.001 | 0.536 |

## Rule coverage

**MEASURED** References below are in each game's `src`. All five have `match.test.ts` for conservation, projections and replay. Dealer checks are in `apps/web/src/runtime/{tiles,okey-101,batak,pisti,cards}.test.ts`. The corresponding table specs and `matches.spec.ts` exercise the UI, with colour cards in `hidden.spec.ts`.

- Okey · `rules.test.ts` covers deal, indicator and show, false and wild tiles, 12-13-1 versus 13-1-2, groups, seven pairs, finish multipliers, draw/take/pass, bounds, rotation, ties, resignation and bot wild retention. `solver.test.ts` checks partitions.
- 101 · `rules.test.ts` covers starter, low ace, 100/101 and five pairs, discard duty, extensions across seats, exchanges, fines, direct/wild finishes, final draw, void hands and separate rising minima. `pairs.test.ts` covers opponent-only increases, partner exemption, combined standings, exhaustion, ties and resignation. `solver.test.ts` checks packing.
- Batak · `rules.test.ts` covers auction, forced four, ceiling, following, beating, overtrumping, unbroken trump, leadership, failed bids, zero tricks, ties and resignation. `forms.test.ts` covers forced seven, open partner control, combined scores, cheapest compulsory trump and spades promises.
- Pişti · `rules.test.ts` covers centre jacks, batches, captures, first look, single/double bonuses, last and unclaimed piles, card points, tied majority, partner heaps, simultaneous targets, rotation and resignation.
- Colour cards · `rules.test.ts` covers deck, matching, draw restriction, pass, two-seat skip/reverse, catches on repeat turns, reshuffle, stacking, final penalties, limit scores and departures.

## Findings

- **MEASURED · medium · fixed** The 101 bot discarded with a 115 minimum because sorting preferred a 111 finish over a legal 119 opening. The new regression failed before the change and passed after it. Bot and rack sorting pass the applicable threshold to the new optional sixth `solve` argument. Existing callers keep the 101 default. No wire change.
- **MEASURED · low · open** Okey's Turkish hand result says everyone loses points even though the winner keeps theirs. In `packages/i18n/src/tr.ts:602,606–609`, replace `Herkesten/herkesten` with `Diğer oyunculardan/diğer oyunculardan`. At `packages/i18n/src/en.ts:600`, change `from everybody` to `from everybody else`. These files belong to another package.

**MEASURED** Built app, `PLAYWRIGHT_PORT=4521 corepack pnpm exec playwright test q2tmp --project chromium --project webkit --workers 3`, 34/34 passed at 360×640, 390×844 and 1280×800. Each game ran at each size, rotating option values. Covered rules, mid-hand reload, home and resume, a hand or match, scoring and resignation. No page or console errors in this run. Reviewed 14 screenshots across both engines. No blocked controls or horizontal overflow observed. The first run had 21 failures. The harness expected an immediate result after a multiplayer resignation and WebKit logged a stylesheet CSP error per screenshot. Waiting for remaining bots and separating screenshots from console checks resolved both without changing CSP.

**BLOCKED** No physical devices, live rooms, relay measurements or exhaustive strategy evaluation. The temporary scripts are excluded from the repository.
