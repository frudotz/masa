# 101 Okey (Yüzbir), rules version 1

**ASSUMED (scope)** Four individual seats with penalties enabled. Fixed opening thresholds are the default and rising thresholds (katlamalı) are a table option, as are partners (eşli). Indicator bonus and double-joker declaration are outside scope. The lowest cumulative score after the agreed number of hands wins.

## Sources

**SOURCED** Accessed 2026-12-29. The letters below refer to independent descriptions. T is a tournament regulation for partners. Only its common rules are used here. The remaining descriptions are table rules, with differences recorded below.

- [T · Tournament regulations, sections II–III and FAQ](https://medya.barobirlik.org.tr/barowebsite/uploads/52/kural1.pdf)
- [A · Opening, table play and scoring](https://oyna.app/okey/101-okey-kurallari/)
- [B · Classic and rising thresholds, penalty table](https://segames.com.tr/101-okey-kurallari/)
- [C · Rules, 101 section](https://www.okeyevi.com.tr/OyunKurallari.aspx)
- [D · Fixed match length and alternative run rule](https://zipi.games/tr/kurallar/okey-101/)
- [E · Deal, pairs and exhaustion](https://www.altinstar.com/okey-nasil-oynanir/okey-101-kurallar)
- [F · Alternative first turn](https://101sayac.com/101-okey/101-okeyde-sira-duzeni-tas-cekme-atma)
- [G · First action and fines](https://casualino-jsc.helpshift.com/hc/tr/29-vip-okey/faq/2766-okey-101-how-to-play/)
- [I · Independent minimums for sets and pairs](https://www.rekoroyun.com/101-okey.html)
- [H · Alternative exhaustion scoring](https://kuralatlas.com.tr/oyunlar/101-okey/)

## Deal and turns

- **SOURCED (A, B, E, T)** Two copies of numbers 1–13 in four colours plus two false jokers give 106 tiles. Deal 22 to the starter and 21 to each other seat. Turn a numbered indicator, leaving 20 draws. If a false joker comes up, pass over it (A, T). The next number of the same colour, wrapping 13 to 1, is wild in both copies. A false joker always represents that numbered face. The indicator stays out of play and earns nothing (T, A, C).
- **SOURCED (A, D, G)** The starter discards without drawing. Each following seat, including on its first turn, draws one concealed tile or takes the immediately preceding player's last discard, may open and play on the table, then discards one tile to the next seat. **ASSUMED (Q1)** The starter's first action is restricted to the discard. No waiting round for anyone else.
- **SOURCED (A, B, D)** Taking from the left commits the player to using that tile on the table this turn. A closed player must open. **ASSUMED (Q2, following A)** The exact physical tile must be down when the take commits. It may enter the opening, another legal meld, an extension or an exchange after opening. The player may first extend a run to make the tile fit. Returning it, keeping it and using it as the last discard are forbidden.
- **SOURCED (A, T, C)** A turn always leaves one tile to discard. Discarding the last tile wins immediately. **SOURCED (A, B, E)** When the pile runs out, score the racks without a winner if nobody finishes. **ASSUMED (Q3, following A)** The last draw still gets a full turn. Its discard ends play immediately.

## Opening and table play

- **SOURCED (T, A, B, C)** Open in one action with at least 101 in runs and groups, or at least five pairs. No mixing in the opening. Count every represented number, including the face occupied by a wild. The thresholds stay fixed by default (B, C). A run ascends within one colour for at least three tiles. A group has three or four distinct colours of one number. A pair has two matching faces. The 1 is low only (T, A, C). Wilds may complete pairs (A, D). **ASSUMED** Two wilds can declare any matching pair (A), including a face also held elsewhere.
- **SOURCED (T, A, H)** A player can go out below 101 by laying everything except the discard in new runs and groups at once. No further operations before discarding. With fixed opening this exception also applies after another player has opened. The elden multiplier depends separately on whether anyone had opened before this turn (T, A, B, C).
- **SOURCED (T, A, C)** Once open, including later in that turn, add to any player's runs at either end or supply a missing group colour. A pair cannot grow. A sets opener can lay more runs and groups and, once someone has opened pairs, new pairs. A pairs opener may lay only new pairs but may extend runs and groups. **ASSUMED (Q4)** Each extension adds one tile. No turn-wide cap.
- **SOURCED (B, I)** With `rising=yes`, a new opening needs at least one point above the previous sets opening or one pair above the previous pairs opening, tracking the two minimums separately. Each starts at 101 or five pairs on a new hand. **ASSUMED** Adds and later lays by someone already open do not move either minimum. The existing low sets finish exception applies until the sets minimum has risen and never lowers it.
- **SOURCED (T, A, C)** Only after opening, replace a table wild with its matching natural, including in a pair. A run's represented numbers stay fixed. In a three-tile group the wild's colour remains ambiguous. Supply the fourth colour first, then replace the wild with the remaining colour (A, C). No fine for taking it (A, C). **ASSUMED (Q5)** The returned wild goes to the rack and may stay there. For two wilds in a full group, their declared positions resolve the exchange.
- **SOURCED (T, A, C, E)** Four pair openings void the hand. **ASSUMED** Void immediately, cancel fines, redeal the same hand number with the same starter. Otherwise rotate the starter after each hand.

## Scoring

**SOURCED (A, B, C, T)** Begin at zero. Multiply the winner's credit and all ordinary rack charges by the finish factor below. A player who opened pairs doubles their own losing rack charge again.

| Finish | Factor | Winner | Unopened loser |
| --- | ---: | ---: | ---: |
| Normal | 1 | −101 | 202 |
| Pairs opener, or first opener finishing that same turn | 2 | −202 | 404 |
| Wild as last discard | 2 | −202 | 404 |
| Pairs or first-opening finish with wild | 4 | −404 | 808 |
| Exhausted | 1 | none | 202 |

- **SOURCED (A, B)** Opened losers sum the numbers left, with false jokers worth the wild face's number. Each remaining real wild costs another 101. **ASSUMED (Q6, following A)** Add wild charges outside all multipliers and only for opened losers. The unopened charge is fixed.
- **SOURCED (A, B, C, G)** Add 101 for each nonfinal discard of a wild or a tile immediately extendable on any row, even before opening. Check the table after this turn's moves. **ASSUMED (Q6, following A)** Fines are flat and automatic. A replacement alone is not an extension. An ambiguous group accepts either missing colour. The final discard is exempt. A false joker gets no special finish bonus.
- **SOURCED (B, D, T)** Sum hands over a fixed match and prefer the lowest total. The table chooses nine (default), five or three hands (read on 2026-12-29, see `docs/research/P-12-rule-options.md`). **ASSUMED** Nine as default (D), ties share victory, negative totals are allowed.

## Partners

**SOURCED** Accessed 2026-12-29. A table option (`form`: `solo`, the default, or `pairs`). T, A to I above are used where they speak of partners, with:

- [J · Partner scoring, fines and ties](https://okey101cetele.com/blog/esli-101-turnuva-kurallari)
- [K · Partner table, score sheet and rising thresholds](https://segames.com.tr/101-okey-kurallari/) (the description B, read again)
- [L · Partner scoring, the finisher's side](https://kerizim.com/101-okey-esli-ve-katlamali)
- [M · Partner fines and totals](http://101okeyy.blogspot.com/p/puanlama-ve-cezalar.html)

| Rule | Sources | Where they differ |
| --- | --- | --- |
| Partners sit opposite. A side's total is the sum of both, the lower one wins. | T, I, J, K, L | None found. |
| The finisher's partner is charged nothing for the rack, opened or not. | T, I, J, K, M | L writes the finisher's credit for the partner too. |
| Each of the two opponents is charged alone, with the same finish factor as without partners. | T, J, M | L doubles the charge if neither opponent has opened. J halves it for an unopened loser whose partner has opened, in two finishes. Neither is played. |
| Opening is per player. Adding to the partner's rows is allowed like to any other. | A, L | None found for adding. |
| Rising openings: only the other side's openings raise a minimum. | J, K | L raises it for everybody, and so may I. |

**ASSUMED (most common reading, or no second source)**

- The finisher's partner keeps their own flat fines for throws, as the finisher does. J and K write no score for the partner for the hand, L cancels the fines of both. None says it clearly for the other fines.
- An equal sum of both sides is a draw with no winner, as ties are shared without partners. L agrees; J plays another hand.
- Elden still means that nobody, the partner included, had opened before the turn (T's "other players").
- Two or three pairs openers change nothing. Four pair openings still void the hand (T, H); J scores it normally.
- A resignation ends the match and the other side wins.
- With the hand exhausted nobody has finished, so no rack charge is waived.

## House-rule questions for the owner

**ASSUMED** These choices follow the cited descriptions where they agree. No survey of Turkish tables establishes prevalence.

1. Keep the starter's discard-only first turn (A, G), or allow opening before it (F)?
2. Require immediate table use even after opening (A, B, D), or relax it for open players (F)? Must the taken tile itself be in the initial opening, as in T and E?
3. Keep scoring when nobody opens (A, B), replay that hand (C), or waive ordinary charges on exhaustion (H)?
4. Keep unrestricted consecutive additions (A), or limit pair openers to two at a time (T)? Keep 1 low (T, A, C), or allow 12-13-1 (D)?
5. Keep exchanges (T, A, C), forbid them (D), or fine the player who supplied the wild (B)? Include the double-joker finish from T, omitted by C?
6. Keep flat wild charges and automatic fines (A), or count wilds inside the rack total (D) and require someone to call an offending discard (T)? Should invalid opening attempts incur a fine (T, C)?
7. Keep the first-opener condition for elden (T, A, B, C), or double every same-turn opening finish (D)?
8. The length is a choice at the table since 2026-12-29, and so are partners (see below).
9. Partners: should the finisher's partner also escape their own throwing fines, or get the finisher's credit too? Should an unopened loser whose partner has opened pay half in the two wild-discard factors (J)? Should two opening pairs sides void the hand differently (J)? How should an equal team sum end (another hand, J)?

## Engine contract

**ASSUMED (API and security design)** Hidden GameModule `okey101`, id `okey-101`, version 1. Pass four distinct player ids in turn order, optional zero-based `first` (default 0) and optional signed `options` (`form`: `solo` or `pairs`, `hands`: 9, 5 or 3, `rising`: `no` or `yes`). The test-only `hands` override accepts 1–100. The trusted authority supplies a permutation of 0–105 for creation and each `deal` only. Other facts must be null. The authority sees private tiles and can bias deals. Use sealed actions and event digests per ADR-0002.

Ids below 104 map to face `id % 52`, with red, yellow, blue and black in blocks of thirteen starting at 1. Ids 104 and 105 are false jokers. Each meld holds parallel `tiles` and `faces` arrays, including represented faces for wilds. Runs are in ascending order. Table rows have stable zero-based indices and an owner.

| Action | Effect |
| --- | --- |
| `draw` | Move from draw to discard phase with a private tile. |
| `take { moves }` | Remove the left top and atomically apply 1–44 ordered lay, add or swap operations. The tile must end on the table. |
| `lay { melds }` | Open or place more melds of one kind. |
| `add { row, tile, face }` | Extend a run or group, declaring the represented face. |
| `swap { row, tile, joker }` | Exchange a matching natural for the named physical wild. |
| `discard { tile }` | Pass the turn or end the hand. |
| `deal` | Any seat may start the next hand between hands. |
| `resign` | Any seat may end the match. Lowest previous total among the others wins. With partners the other side wins. |

In discard phase, lay, add and swap may repeat unless `mustDiscard` is set. Invalid requests have no effect or fine. Committed rows cannot be withdrawn. A take needs at most 22 rack placements plus 22 replacements since only naturals can replace a wild. The public table includes full discard history still in each pile, rows, modes, sizes, indicator, pile count, scores, fines and hand results. Signed options are public when provided, and a rising table records the two current opening minimums. Each opening verifies them against the laid melds. With partners it records them per side (`teamOpenings`, by seat modulo 2) instead. A view contains only its owner's sorted rack. A projected event carries a replacement rack only for its actor or the viewer's own new deal. Spectators receive neither. No public draw id or losing rack is sent.

## Bot and tests

**ASSUMED (algorithm)** `solve` packs disjoint physical subsets by memoizing remaining ids. Runs of six or more split into runs of three to five with the same total. For sets it maximizes points, for pairs the count. Optional constraints prioritize the offered tile and reserve a discard, preferring complete finishes. `legalActions` supplies representative layouts and single-operation takes, all immediate extensions, swaps and discards. It omits resignation and does not enumerate every compound take or equivalent layout. Validation accepts custom layouts. The projection-only bot opens, lays off and exchanges greedily. It protects potential combinations before opening and sheds high tiles after opening, avoiding fines. It can miss multi-step finishes.

**MEASURED** macOS arm64, Node 24.24.0, `corepack pnpm exec vitest run games/okey-101`. 29 tests including 250 small racks per solver mode against an independent exhaustive oracle, 20 random two-hand matches checking all 106 ids and view reduction, five twin viewers through a redeal, SDK replay and a seeded 12-match comparison.

**MEASURED** Same host, `node games/okey-101/scripts/simulate.mjs 200`. Seeds 7919 × (match index + 1), rotating starter and bot seat independently. Random players sample uniformly from the returned legal-action list. Shared wins count fractionally.

| Metric | Four bots | One bot and three random players |
| --- | ---: | ---: |
| Matches | 200 | 200 |
| Scored hands | 1,800 | 1,800 |
| Additional void hands | 8 | 1 |
| Finished before exhaustion or on last draw | 39.72% | 9.67% |
| Exhausted without winner | 60.28% | 90.33% |

**MEASURED** The single bot won 98.5% of match credit and finished 8.56% of scored hands. Across both line-ups, 120,114 timed bot actions including deals had median 0.01 ms, p99 0.41 ms and maximum 19.40 ms. **BLOCKED** Human strength and phone performance were not tested because the simulation used only software players on one desktop.
