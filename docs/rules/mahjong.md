# Mahjong (Hong Kong style), rules version 1, draft contract

**ASSUMED (scope)** Four individual seats. 136 tiles without flowers. One east round. The variant is not yet approved by the owner, see [docs/research/G-09-mahjong.md](../research/G-09-mahjong.md). No code exists.

## Sources

**SOURCED** Accessed 2026-12-29. Table rules that differ are marked.

- [A · Faan, payment and common changes](https://en.wikipedia.org/wiki/Hong_Kong_mahjong_scoring_rules)
- [B · Deal, turns, claims and draws](https://therulebook.com/board-games/hong-kong-mahjong/)
- [C · Claims, kongs and special hands](https://mahjong4friends.com/guides/hong-kong-old-style-mahjong-guide)
- [D · Faan table and payment](https://www.mahjonggame.hk/learn/hk-mahjong/scoring)
- [E · Complete table rules and scored examples](https://tablemahjong.com/mahjong-rules/)
- [F · Rules with other choices](https://www.playfacetoface.com/hong-kong-mahjong-rules)
- [G · Home rules, kongs and dealer](https://danielchung.design/mahjong)
- [H · How to play](https://mahjonghouse.app/how-to-play)
- [I · Turns, kongs and priority](https://mahjongtime.com/Hong-Kong-Mahjong-Rules-4.html)
- [J · General rules, ties on one discard](https://en.wikipedia.org/wiki/Mahjong)

## Tiles

**SOURCED (A, B, C, E)** Four copies of each of 34 faces:

| Faces   | Turkish                             | Ids     |
| ------- | ----------------------------------- | ------- |
| 1–9     | Yazı (characters)                   | 0–35    |
| 1–9     | Daire (circles)                     | 36–71   |
| 1–9     | Bambu (bamboo)                      | 72–107  |
| 4 winds | Doğu, Güney, Batı, Kuzey            | 108–123 |
| 3 drags | Kırmızı, Yeşil, Beyaz (ejderhalar) | 124–135 |

**ASSUMED (design)** Face is `floor(id / 4)`. Winds and dragons are honours. There is no wild tile.

## Seats, deal and turn

- **SOURCED (B, C, E, F)** One seat is East, the dealer. South, West and North follow in turn order, counter-clockwise. Seat winds move with the deal. The round wind of an east round is East.
- **SOURCED (B, C, F, G)** The dealer gets 14 tiles, the others 13. The dealer starts by winning, declaring a kong or discarding.
- **SOURCED (B, C, E, F, G)** A later turn draws one tile, then wins, declares a kong or discards one tile face up. A player who took a discard does not draw and then discards.
- **SOURCED (B, C, I)** Some tiles are set aside for replacements. **ASSUMED (B's number)** 14 tiles form the dead wall. 69 tiles are left to draw after the deal. Replacements come from the dead wall and do not shorten the live wall. G uses both ends of one wall instead (open question Q1).

## Claims

- **SOURCED (B, C, E, F, G, H, I)** Any other player may take the last discard to win, for a kong or for a pong. Only the next player may take it for a chow (three in a row in one suit). A win beats a pong or kong, which beats a chow. Only the last discard can be taken.
- **SOURCED (C, E, G)** A taken set lies open and cannot be changed. A claim that is not used is lost when the next tile is drawn.
- **SOURCED (E, G, H, I)** If two can win on one discard, the first in turn order after the discarder wins. **Option `winners`** (`nearest`, default, or `all`): in other tables all of them win and the discarder pays each (F, J. H names it as a home rule).
- **SOURCED (A, D, E)** A chow may complete a winning hand. B denies this for some tables. One source, so it is not offered.
- **ASSUMED** Passing has no later effect. No penalty for passing a win.

## Kongs

- **SOURCED (B, C, E, G)** Three kinds. A taken kong: three in hand and the discard. A concealed kong: four in hand, declared on the own turn. An added kong: the fourth tile put on an own open pong on the own turn. A discard cannot be used to add. Each kong is followed by a replacement tile.
- **SOURCED (A, D, F, G)** An added kong can be robbed: a player whose hand the tile completes wins. The kong is not made.
- **SOURCED (B, G)** A concealed kong cannot be robbed. F makes an exception for thirteen orphans, one source (Q2).
- **ASSUMED** A kong of one's own is declared after a draw, also after a replacement draw, not right after taking a chow or pong. It may be declared later than the draw that completed it (G). The faces of a concealed kong are public (B. J turns them face down, Q3).

## Winning hands

- **SOURCED (B, C, E, F, H)** Four sets and a pair. A set is a chow, a pong or a kong.
- **SOURCED (A, C, D, F)** Thirteen orphans: one of every 1, 9, wind and dragon, plus a second of any of them.
- **SOURCED (A, D, F)** **Option `pairs`** (`no`, default, or `yes`): seven different pairs, nothing open. D and E do not treat it as a standard hand.
- **SOURCED (A, B, E, F, G)** The hand needs the table's minimum faan. **Option `minimum`** (3, default, 1 or 0): three is traditional (A, B, D, F, G), lower minimums are played by others (B, D: one; E, F: none).

## Scoring

### Faan

Patterns add up. The reading with the most faan counts.

| Pattern                                             |  Faan | Sources       | Tables differ                |
| --------------------------------------------------- | ----: | ------------- | ---------------------------- |
| Self-drawn winning tile                             |     1 | A, B, D, E, F |                              |
| Concealed hand, no set taken                        |     1 | A, D, E, F, G | see concealed kong below     |
| All chows                                           |     1 | A, D, E, F    |                              |
| Each pong or kong of a dragon                       |     1 | A, B, D, E, F |                              |
| Pong or kong of the own seat wind                   |     1 | A, B, D, E, F |                              |
| Pong or kong of the round wind                      |     1 | A, B, D, E, F |                              |
| Last tile of the wall or last discard               |     1 | A, D, G       |                              |
| Replacement tile after a kong, besides self-drawn   |     1 | A, B, D, G    |                              |
| Robbing a kong                                      |     1 | A, B, D, G    |                              |
| All pongs or kongs                                  |     3 | A, B, D, E, F |                              |
| One suit with honours                               |     3 | A, B, D, E, F |                              |
| One suit only                                       |     7 | A, B, D, E, F |                              |
| All pongs of 1, 9 and honours (includes all pongs)  |     4 | A, D, E, G    |                              |
| Seven pairs (option)                                |     4 | A, D, F       |                              |
| Two dragon pongs and a dragon pair (includes both)  |     5 | A, D, E, G    | F adds the two pongs         |
| Three wind pongs and a wind pair                    |     6 | A, D, E, G    | see below; C, F pay more     |
| Three dragon pongs (includes them)                  |     8 | A, C, D, E, G | F pays more                  |
| Limit hands                                         | limit |               | values differ, all pay limit |

**SOURCED** Limit hands: thirteen orphans (A, C, D, F), four wind pongs (A, C, D, E), only honours (A, D, G; E gives 10), only 1s and 9s (A, D, E), nine gates (A, B, C, D, E, F), four kongs (A, D, E), four concealed pongs (A, E, B; D and G give 8), the dealer winning with the first 14 (A, D, G) and winning on the dealer's first discard (A, D, G). Four concealed pongs may take a discard only for the pair (A, D, E). Nine gates is 1112345678999 of one suit, concealed, plus any tile of that suit. A limit hand adds nothing else.

**Stacking.** **ASSUMED** (E, G) The seat and round wind are not counted again inside three wind pongs; A and D add them. **SOURCED (A, D)** One suit with honours is already in that 6. **SOURCED (A, D)** Seven pairs may add the one-suit patterns, and **(A, F)** not the concealed hand.

**ASSUMED** A concealed kong keeps the hand concealed (E, G). D and F say it does not: possible option `concealedKong`.

### Points

**SOURCED (B, C, D, F)** A cap limits faan. **Option `limit`** (10, default: D, F, G; or 8: B, C; or 13: A, E).

**SOURCED (A, C, D)** Default scale ("half spicy"). **ASSUMED** Another scale (`2^faan`: A, B, E) is a possible option.

| Faan | 0 | 1 | 2 | 3 |  4 |  5 |  6 |  7 |  8 |  9 |  10 |  11 |  12 |  13 |
| ---- | -: | -: | -: | -: | -: | -: | -: | -: | -: | -: | --: | --: | --: | --: |
| Base | 1 | 2 | 4 | 8 | 16 | 24 | 32 | 48 | 64 | 96 | 128 | 192 | 256 | 384 |

- **SOURCED (A, D)** Win on a discard: the discarder pays 4 × base. Self-drawn: each of the three pays 2 × base.
- **SOURCED (A, C)** **Option `payment`** (`discarder`, default, or `shared`): shared, on a discard the discarder pays 2 × base and the other two 1 × base each.
- **SOURCED (A, D, E, G vs B, F)** **Option `dealer`** (`single`, default, or `double`): double, every payment to or from the dealer is doubled.
- **ASSUMED** All start at 0, scores may be negative, the sum is always 0. With `all` winners each is paid as if alone.

### Worked examples

**ASSUMED** Computed by hand, default options, round wind East. Y, D, B = yazı, daire, bambu.

| # | Hand (open sets marked *)                            | Win            | Faan                                      | Base | Payment                                    |
| - | ---------------------------------------------------- | -------------- | ----------------------------------------- | ---: | ------------------------------------------ |
| 1 | B123* B456* West* Red* B99, winner South             | discard        | one suit with honours 3 + red 1 = 4       |   16 | discarder 64. Shared: 32, 16, 16           |
| 2 | Y234 D345 D678 B567 Y88, winner South                | self-drawn     | self 1 + concealed 1 + all chows 1 = 3    |    8 | each 16, winner +48. Dealer double: 32, 16, 16 |
| 3 | East* Y555 D777 B222 White White, winner East        | discard        | all pongs 3 + seat 1 + round 1 = 5        |   24 | discarder 96                               |
| 4 | D111* D333 D555 D888 D99, winner West                | discard of D9  | one suit 7 + all pongs 3 = 10             |  128 | discarder 512                              |
| 5 | Red* Green Y123 Y456 White White, winner North       | discard        | two dragon pongs and pair 5 + one suit 3 = 8 |   64 | discarder 256                           |
| 6 | the same as 5                                        | self-drawn     | 8 + self 1 = 9                            |   96 | each 192, winner +576                      |
| 7 | B123* D456 Y789 D222 B55, winner South               | discard        | nothing = 0                               |    1 | not allowed at 3 or 1. At 0: discarder 4   |

Hand 2 cannot be won from a discard at minimum 3 (2 faan). Hand 4 self-drawn has 11 faan, capped at 10: each pays 256.

## Draw, deal rotation, match end

- **SOURCED (B, E, F, G)** The live wall is empty and nobody takes the last discard: the hand is drawn, nothing is paid.
- **ASSUMED** The last discard can be taken only to win.
- **SOURCED (B, E, F, G)** The dealer keeps the deal after winning or after a draw. Otherwise it passes to the next seat.
- **ASSUMED** With `all` winners the dealer keeps the deal if they are among them.
- **SOURCED (B, E, F)** A round ends when each seat has given up the deal. A full game is four rounds. E also plays one east round.
- **ASSUMED (scope and cost)** The match is one east round, and ends after the 8th hand at the latest (Q4). Highest score wins, ties share. No false win is possible, because the program accepts only legal hands.
- **ASSUMED (project convention)** A resignation ends the match. The highest score among the other three wins. A person who does not return ends the match without a result, as in the other hidden games.

## Possible room options

Differences that two sources confirm, per [OPTIONS.md](OPTIONS.md):

| Option          | Values (default first)   | First version  |
| --------------- | ------------------------ | -------------- |
| `minimum`       | 3, 1, 0                  | yes            |
| `pairs`         | no, yes                  | yes            |
| `winners`       | nearest, all             | yes            |
| `payment`       | discarder, shared        | yes            |
| `dealer`        | single, double           | yes            |
| `limit`         | 10, 8, 13                | later          |
| `concealedKong` | keeps, breaks            | later          |
| scale           | half spicy, `2^faan`     | later          |
| flowers         | no, yes (8 more tiles)   | later (D, G)   |
| rounds          | 1 only                   | 4 do not fit the relay quota |

## Open questions

- **Q1** Dead wall of fixed size, or one wall drawn from both ends (G)? Does the live wall shrink after a kong?
- **Q2** May thirteen orphans rob a concealed kong (F only)?
- **Q3** Show the faces of a concealed kong to the others (B) or not (J)?
- **Q4** The limit of 8 hands has no source. It exists for the relay quota.
- **Q5** A ban on winning after passing a win until the next own draw was not confirmed for Hong Kong tables, so there is none.
- **Q6** Kong right after taking a chow or pong: forbidden in other variants' rulebooks, not stated for Hong Kong.

## Engine contract

**ASSUMED (API and security design)** Hidden GameModule `mahjong`, version 1. Four distinct player ids in turn order, optional `first` and signed `options`. The authority supplies a permutation of 0–135 at creation and at each `deal`, and nothing else. Trusted dealer per ADR-0002 with its own hash domain `mahjong-view`. Game and engine stay free of DOM, network, time and randomness.

### Phases and actions

| Phase   | Action                               | Actor             | Effect                                                             |
| ------- | ------------------------------------ | ----------------- | ------------------------------------------------------------------ |
| `turn`  | `discard { tile }`                   | on turn           | to `claim`                                                         |
| `turn`  | `kong { tile }`                      | on turn           | concealed: replacement. Added: to `rob`                            |
| `turn`  | `win`                                | on turn           | hand ends                                                          |
| `claim` | `chow { tiles: [a, b] }`             | next seat         | set opens, their `turn`                                            |
| `claim` | `pong`, `kong`                       | another seat      | set opens, their `turn`, a kong draws a replacement                |
| `claim` | `win`                                | another seat      | recorded. With `nearest` the hand ends                             |
| `rob`   | `win`                                | another seat      | the same, the added tile leaves the kong                           |
| `claim` | `advance`                            | dealer, no signer | next seat draws, or draw of the hand, or settles recorded wins     |
| `rob`   | `advance`                            | dealer, no signer | kong stands and draws its replacement, or settles recorded wins    |
| `over`  | `deal`                               | any seat          | next hand                                                          |
| any     | `resign`                             | any seat          | match ends                                                         |

`pass` is not an engine action. It is a message to the dealer and leaves no trace. Drawing is not an action: there is no choice in it, so it happens inside `advance`. With `all` winners, each winner signs an own claim and the dealer commits them one after another in turn order, then `advance`.

`advance` is never merged into the discard, even when nobody can claim. A merged entry would tell everybody that nobody could.

### Public table

Players, options, round wind, dealer, hand number, turn, phase, number of tiles left in the live wall and replacements used, the discards of each seat in order with a common sequence number, the last discard, each seat's open sets (kind, tiles, from whom), concealed tile counts, scores, recorded winners, the result of the hand (winner's tiles, faan lines, payments) and the end of the match.

### Private view

`{ kind: 'view', table, seat, hand, drawn }`: the own concealed tiles sorted, and the tile just drawn. Spectators get an empty hand. Wall order and other hands never leave the dealer. At the end of a hand only winners' tiles are shown.

### Events

The full event holds actor, action, the drawn tile and, for `deal`, the hands and wall. The projected event carries a drawn tile only for its receiver and a new hand only for its owner. Discards, sets and winners' tiles are public.

### What a guest checks

Turn order, hand sizes, wall count, that no tile is in two places, that a taken set follows from the discard and the claimer's signature, and the whole winning hand with its faan and payments. A guest that sent a claim within the first 3 seconds and sees a lower claim or `advance` committed has found a faulty dealer, and the match stops.

**Dealer's word (not prevented):** the order of the wall, seeing all hands, ignoring or delaying a claim, and choosing bot moves with that knowledge.

## The claim window

The problem: after a discard up to three seats may act, and whether a seat *may* act depends on its hidden tiles. A window that only opens for some players, or that closes faster when nobody can claim, leaks that.

**ASSUMED (design, needs architecture and security review, extends ADR-0002)**

1. The discard is committed as usual. Each client computes from its own view what it can claim. The dealer can compute the same for all seats.
2. Only a seat that can claim sends anything: a signed claim or `pass`, sealed, **to the dealer only**. Other seats never receive it. No entry, vote or broadcast.
3. The dealer keeps claims for this revision until the window closes, instead of taking the first action that arrives.
4. **The window never closes before 3 seconds**, also when no seat can claim. This floor is kept by a timer in the dealer's browser. The room service has no timer and learns nothing new.
5. A seat that can claim has 10 seconds. After that it counts as `pass`. Bots and `advance` use the same floor.
6. At closing the dealer commits the winning claim (the claimer's own signed action), or `advance`. Lost claims are dropped and never shown.
7. A seat that times out twice in a row is auto-passed after the floor until it acts again, and its client says so. It can still claim within the floor.

**A stalled seat** delays a discard by at most 10 seconds, and only one it could claim. On its own turn it blocks as in every other game. A stalled or backgrounded dealer stops the match, as everywhere with a host dealer.

**What still leaks:** a window longer than 3 seconds shows that somebody is deciding, not who or what. The same pause happens at a real table. The dealer learns nothing new. A relay operator could see that a seat sent a frame. If the owner wants no timing leak at all, the window can instead close at a fixed 6 seconds whatever happens, and late claims are lost.

The MCR 2006 rulebook gives 3 seconds for calling a pung (see the research file). Whether 3 and 10 seconds suit phones is **BLOCKED** until a test with people.

### Explicit pass from everybody

Asking all three after every discard, and waiting for them:

- **As certified entries:** about 18 more frames per discard. A long match then needs about 80 leases. It does not fit, and it publishes who passed.
- **As messages to the dealer only:** 3 frames per discard, about 3 more leases per match. It hides nothing from other players that the floor does not already hide, because they never see these messages. Without the floor it only helps if a player with no claim taps as slowly as one with a claim, which means three taps after every discard on phones. Not recommended.

### Local play

Passing one device around would need a handover after every discard. The first version offers local play for one person with three bots only.

## Relay estimate

**ASSUMED**, nothing measured. Limit: 40 leases × 300 inbound frames = 12,000 frames per room ([model.mjs](../../experiments/r06-cost/model.mjs), `ROOM_LEASES`). Four people, every link relayed.

- A committed entry costs about 8 frames. **SOURCED** from the repo: R-07 gives 6 per guest move, and the Okey model in model.mjs about 7.8 per decision.
- One discard is two entries (discard, then `advance` or a claim) plus at most about one claim message: about 17 frames.
- Typical east round: 7 hands × 50 discards × 17 = about 5,950 frames, **20 leases**, about 320 Durable Object requests (frames / 20 + leases).
- Worst case under the 8-hand limit: 8 × 86 (69 draws, 16 claims, the dealer's first) × 17 = about 11,700 frames, **39 leases**. Setup, deals and kongs are not counted, so the margin of one lease is thin.
- A second long match in the same room may run out. Then the relay stops and nothing is bought (ADR-0007). Direct links cost no frames.
- At a 50 % account share the model has 937 leases a day and stops new relay matches at 70 %: about 32 typical fully relayed matches a day, shared with all other games.

Implementation must measure whole matches (`MEASURE=1`) and add them to model.mjs. If the worst case does not fit, lower the hand limit, not the quota.

## UI notes, 320 and 390 px

**ASSUMED**, not drawn or tested. The owner approves a mock-up before code.

- **Own tiles:** two rows of 7, like the Okey rack. About 43 px wide at 320 and 53 px at 390. One row of 14 would be about 22 px, too small to tap. The drawn tile sits apart at the end. Tap to select, tap again to throw.
- **Own open sets:** one line of small tiles above the rack.
- **Other players:** three horizontal strips, one each: wind, name, score, hidden tile count, open sets as small tiles. Four kongs are 16 tiles, which fits at 320 px with 17 px tiles. A tap enlarges a strip.
- **Discards:** one shared pool in the order thrown, 12 small tiles per row, scrolling, the last one large and marked with its owner. Passing has no lasting effect, so who threw an old tile matters little. It is shown on tap.
- **Claims:** large buttons over the rack only when something is possible: "Bitir", "Üçlü al", "Dörtlü al", "Seri al", "Geç", with the tiles that would be used and a bar for the time left. No sound or motion that others could notice.
- **Faan:** before claiming a win show "Elin 2 faan, en az 3 gerekli". The win screen lists each pattern on its own line.

### Tile faces

Own drawings in SVG in the traditional design, because people should recognise the game (owner's rule for all classic games). No copied artwork and no Unicode tile glyphs, whose look differs between phones.

- Yazı: the Chinese numeral over 萬. Daire: ringed circles. Bambu: jointed sticks, and a bird of our own for the 1.
- Winds: 東 南 西 北. Dragons: 中, 發 and an empty frame.
- A small number, or the letter D, G, B, K for a wind, in the corner helps people who do not read the characters.
- The characters are drawn as paths from an openly licensed font (licence recorded in `NOTICE.md`), so no phone has to have them.
- Colour is never the only difference.

### Words

| Term    | Turkish in the app                    |
| ------- | ------------------------------------- |
| chow    | Seri (al)                             |
| pong    | Üçlü (al)                             |
| kong    | Dörtlü (al, aç)                       |
| win     | Bitir                                 |
| pass    | Geç                                   |
| discard | Taş at                                |
| wall    | Duvar, "kalan taş"                    |
| dealer  | Dağıtan                               |
| faan    | faan, explained once as "el puanı katı" |
