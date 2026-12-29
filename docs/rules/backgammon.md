# Tavla, rules version 1

The open-information module in `games/backgammon` runs one game for two players. The winner earns
one or two points.

## Sources

- **SOURCED (WBF)** WBF-Türkiye, traditional rules in the Kuşadası Open regulations. The higher
  opening roller throws both dice for the first turn. A normal win is one point. Mars is two
  points, including when the loser still has a checker on the bar or in the winner's home.
  The game is played without a doubling cube. Accessed 2026-12-29.
  [WBF-Türkiye](https://www.wbfturkey.com/doc/etkinlik/kusadasi1/kurallarkus1eng.htm)
- **SOURCED (İSTAVDER)** The comparison with Turkish play in §2 independently confirms the
  opening reroll, including the possibility of an opening double. The movement and bearing-off
  sections give the shared mechanics. Accessed 2026-12-29.
  [İSTAVDER rules](https://www.istavder.com/tr/wordpress/wp-content/uploads/istavder-vidolu-tavla-kurallari.pdf)
- **SOURCED (TTB)** The traditional event regulations allow moving a checker again after it hits,
  including in the home board, and allow either play order when bearing off. Accessed 2026-12-29.
  [Türkiye Tavla Birliği](https://turkiyetavla.com/turnuva/2285/ibb-1-istanbul-tavla-festivali-geleneksel-tavla/detay)
- **SOURCED (BG)** The move rules describe the symmetric setup, entry from the bar, and compulsory
  dice use. WBF adopts these mechanics for traditional play. Accessed 2026-12-29.
  [Backgammon Galore](https://www.bkgm.com/rules.html)

## Rules

- **SOURCED (BG, İSTAVDER)** Each player has 15 checkers. From each player's own perspective
  there are two on point 24, five on 13, three on 8 and five on 6. Players move in opposite
  directions, from their point 24 toward their point 1.
- **SOURCED (WBF, İSTAVDER)** Each player rolls one die. Ties repeat. The higher roller begins
  by throwing a fresh pair of dice. Players then alternate.
- **SOURCED (BG, TTB)** A turn is a series of separate steps. Use both dice whenever possible,
  in either order. If only one step is possible and either number works, use the higher number.
  If just one number works, use that one. Doubles give four steps, of which as many as possible
  must be played. A completely blocked roll passes the turn.
- **SOURCED (BG, TTB)** A point with two or more opposing checkers is closed. Landing on one
  opposing checker hits it onto the bar. Hitting is optional. A checker may move again after
  hitting. Every step must land legally, even when two dice move the same checker.
- **SOURCED (BG, İSTAVDER)** A player with checkers on the bar must enter them before moving
  other checkers. A 1 enters at the farthest point and a 6 at the sixth point of the opponent's
  home board. Entry can hit. A die left after the last entry may move any eligible checker.
- **SOURCED (BG, İSTAVDER, TTB)** Bear off only once all checkers still in play are in the
  player's home board. A die can take a checker off the corresponding point. An oversized die
  can take a checker off the highest occupied point when the die's point and all higher ones
  are empty. Moving within the home board is also allowed, subject to compulsory dice use.
  A hit interrupts bearing off until the hit checker returns home.
- **ASSUMED (table practice)** The game is over with the last checker, so a turn that bears it off
  is legal with whatever dice did it. `legalActions` still lists one path with the most dice.
- **SOURCED (WBF)** The first player to bear off all 15 checkers wins. If the opponent has borne
  off any, the winner gets one point. Otherwise it is a mars for two points. The location of the
  opponent's remaining checkers does not change the score.

- **ASSUMED (table practice)** A player may resign at any time, also out of turn, as in every other
  game of masa. The opponent wins one point. Resigning is never a mars.

## Engine contract

**ASSUMED (product scope)** One game per match. The match ends at the last bear-off. There is no
target score or artificial turn limit.

**ASSUMED (API design)** `BackgammonAction` is `{ type: 'roll' }`, `{ type: 'move', steps }` or
`{ type: 'resign' }`. `view.end.reason` is `borne-off` or `resignation`.
Each `Step` carries `from` (point or `'bar'`), `to` (point or `'off'`), and the `die` used.
A move submits the whole turn. `legalActions(view)` lists one deterministic path per distinct
ending position. Validation also accepts equivalent ordered paths, preserving their actual step
order in the event. For a table that plays checker by checker, `nextSteps(position, seat, dice,
steps)` lists what may follow the steps so far: only steps that still lead to an accepted turn. An
empty list means that the turn is complete. `playSteps` gives the position so far and `pipCount`
the pips to go. Match results use the SDK's `winners` field and `view.end.points` carries
the score.

**ASSUMED (API design)** `BackgammonView` exposes all state fields, with the SDK's `kind: 'view'`
tag. It contains `turn`, `opening`, `rolled`, `board`, `bar`, `off` and `end`. Points use seat
0's numbering, 1–24, with point 1 at array index 0. Positive counts belong to seat 0. Negative
counts belong to seat 1. `bar`, `off` and `opening` are in seat order.

**ASSUMED (API design)** As in race-board, the client requests a roll and the authority supplies
the dice as facts in the resulting event. The authority supplies one integer for each opening
request, in seat order, and a pair for each playing roll. Moves supply null facts. A tie clears
both opening values and starts again at seat 0. After the opening contest, its winning die
determines the first turn and `rolled` is still null. A blocked playing roll changes the turn in
the roll event itself, so its dice are available in the event for display. A future integration
must use the commitment, nonce and result rules in ADR-0002 for every roll request.

## Tests

The scenario table in `rules.test.ts` covers opening rerolls, direction, compulsory dice use,
bar priority, hits, passes, bearing off, scoring and event validation. The separate generator in
`match.test.ts` compares the legal positions and paths for every distinct opening pair on both
seats and 250 seeded positions. It also checks that `nextSteps`, followed to the end in every
way, gives exactly its set of ordered turns and wins, for all non-double openings and 600 seeded
positions with few checkers. Seeded random games check termination, conservation, projection
and replay. The SDK checkpoint replay also checks the certified engine entry path.

**BLOCKED (published reference counts)** The source search found no published perft counts for
this ruleset and these counting conventions. The test oracle compares whole position sets.

## Bot

`chooseAction(view, playerId)` plays one deterministic level. It scores pip progress, borne-off
checkers, bar penalties, made points, connected blocks and direct shots at exposed checkers.
After contact ends it scores race progress. Equal scores use the first canonical action.

**MEASURED** On Apple M6, macOS arm64, Node 24.24.0, the bot won 238 of 240 seeded games against
uniformly sampled legal end positions, alternating the bot's seat. The slowest of 13,061 timed
decisions, including six spread-board doubles trials, took 6.19 ms. The timer covers the bot
call, including its legal-turn generation and scoring.

```sh
corepack pnpm exec vitest run games/backgammon/src/match.test.ts -t 'clearly beats' --disableConsoleIntercept
```
