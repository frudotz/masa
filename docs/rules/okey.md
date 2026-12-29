# Okey, rules version 1

Classic Turkish Okey for `games/okey`, following the familiar-games decision and ADRs 0002 and 0005. Exactly four seats; empty seats are filled by bots. This is not Okey 101. Measurements below cover software players only.

## Sources

All accessed 2026-12-29. There is no official federation rulebook that we found, so these are well-established descriptions, not an authority.

- **SOURCED (Pagat)** [Okey](https://www.pagat.com/rummy/okey.html)
- **SOURCED (EN)** [Okey, English Wikipedia](https://en.wikipedia.org/wiki/Okey)
- **SOURCED (TR)** [Okey, Turkish Wikipedia](https://tr.wikipedia.org/wiki/Okey)
- **SOURCED (colour)** [Kahve Oyun](https://www.kahveoyun.com/nasiloynanir.html), [Okey Karagül](https://www.okeykaragul.com.tr/renkli-okey-nasil-oynanir.html), [MiniOkey](https://www.miniokey.com/nasil-oynanir/okey)
- **SOURCED (COM)** [Okey Kuralları, com.com.tr](https://com.com.tr/okey/kurallar)

## In one minute

Be the first to arrange fourteen tiles into runs and groups, or into seven pairs, and throw the fifteenth. Each turn you take a tile, from the pile or your left neighbour's last discard, and throw one to your right. Everyone starts with 20 points, or 10 if the table chose so; a lost hand takes points away. When somebody reaches zero, the highest score wins.

## Tiles and deal

- **SOURCED (Pagat, EN, TR, COM)** 106 tiles: 1 to 13 in four colours, twice each, and two false jokers. Four players. The starter receives 15 tiles, the others 14. The starter does not draw and begins by discarding.
- **SOURCED (Pagat, EN, TR, COM)** One tile is turned face up: the indicator (gösterge). The next number in the same colour is the okey; after 13 comes 1. Both okey tiles are wild.
- **SOURCED (Pagat, EN, TR, COM)** A false joker is not wild. It stands for the okey's own number and colour, and nothing else.
- **SOURCED (Pagat)** A false joker cannot be the indicator. **ASSUMED (API design)** The next numbered tile in the shuffled order is turned instead of a new dice throw.
- **ASSUMED (presentation)** Red, yellow, blue and black, paired with a circle, triangle, diamond and square. The stacks and dice of the physical deal are not modelled: with a uniform shuffle they change nothing.

## Turns

- **SOURCED (Pagat, EN, TR, COM)** Play goes one way round the table. You may take only the tile your left neighbour just threw, or draw from the pile, and then you throw one tile to your right. `players` is in turn order: each seat throws to the next.
- **SOURCED (Pagat)** The indicator stays on the table and is never drawn.
- **SOURCED (Pagat, EN, COM)** When the pile is empty and the player to move does not take the discard, the hand ends and nobody scores. Pagat, EN and COM agree; TR is silent. Taking is still allowed with an empty pile.
- **ASSUMED (table practice)** A tile just taken may be thrown again.

## Sets and finishing

- **SOURCED (Pagat, EN, TR, COM)** A run is three or more consecutive numbers of one colour. A group is three or four tiles of one number in different colours. The 1 may follow the 13: 12-13-1 is a run, 13-1-2 is not.
- **ASSUMED** A run is at most thirteen tiles. 2 up to 13 then 1 is allowed; 1 up to 13 then 1 again is not.
- **SOURCED (Pagat, EN, TR, COM)** Finish with all fourteen tiles in runs and groups, or in seven pairs of identical tiles, after throwing the fifteenth. The two are never mixed.
- **SOURCED (Pagat, EN)** In seven pairs the okey pairs with any tile. **ASSUMED** Two okeys, or two false jokers, are a pair.
- **ASSUMED** Nobody has to announce that they are going for pairs. TR says no announcement is needed; COM describes a choice that binds the player to pairs.

## Scoring

- **SOURCED (Pagat, EN, COM)** Everyone starts with 20. A short game with 10 is a choice at the table (read on 2026-12-29, see `docs/research/P-12-rule-options.md`). The winner takes points from each of the other three: 2 for an ordinary finish, 4 for finishing by discarding the okey, 4 for seven pairs.
- **ASSUMED** Seven pairs finished by discarding the okey takes 8: the okey doubles whatever the finish is worth. TR states the doubling but uses other base values (1 for an ordinary finish, 2 or 3 for pairs).
- **SOURCED (colour)** With `colour=yes`, a red or black indicator doubles the finish penalties, including the pairs and okey multipliers. That moves 2/4/4/8 to 4/8/8/16. Yellow and blue indicators use the plain scale. **ASSUMED** The indicator-show bonus is still one point per opponent because it is a separate action. The default is `colour=no`.
- **ASSUMED** Throwing a false joker is an ordinary discard.
- **SOURCED (Pagat, EN, COM)** Whoever holds the tile matching the indicator may show it for one point from each of the others, before first receiving a tile. **ASSUMED** It is shown during one's own first turn. Only one player can hold it, because the other copy lies face up.
- **SOURCED (Pagat, EN, COM)** Play continues hand after hand until somebody has zero or less. **ASSUMED** This is checked when a hand ends, also a drawn one. The highest score wins and equal scores share the win. The starter moves one seat on every hand.
- **ASSUMED** An illegal declaration is refused and costs nothing.

## Left out

**ASSUMED (scope)** None of these variants is included: partners, the double for a hand in one colour (Pagat, EN), the indicator counting as a pair (TR), drawing the indicator as the last tile, and Okey 101.

Two and three players are mentioned as possible (Pagat, EN) but no source describes how, so there are always four seats.

## Engine contract

- `okey` is a hidden GameModule. `create(config, order)` takes a fresh permutation of the ids 0 to 105 from the authority. `config` is `players` (four), optional `first` and optional `options` (`points`: 20, the default, or 10, and `colour`: `no`, the default, or `yes`). `points` beside them sets another number for tests. As with color-cards, the dealer is a `TrustedDealer`: it can see hands and bias a shuffle.
- One match is the whole countdown. After a hand, `view.table.phase` is `over` and anybody may submit `{ type: 'deal' }`; `needsShuffle(action)` is true for it, and the authority then supplies a new permutation as facts. All other facts are null. Never accept a shuffle from a player.
- Ids 0 to 103 have face `id % 52`, being `colour * 13 + number - 1`; 104 and 105 are the false jokers. Helpers: `okeyFace`, `playsAs`, `isOkey`, `isSet`, `isPair`, `isWinningLayout`, `solveSets`, `solvePairs`.
- Intents: `draw`, `take`, `pass` (only with an empty pile), `show`, `deal`, `resign`, `{ type: 'discard', tile }` and `{ type: 'finish', tile, sets }`. `tile` is thrown; `sets` lays out the other fourteen as ids, and the layout is what is validated. Arranging the rack is local to the client and never sent.
- `legalActions(view)` holds at most one `finish` per tile, with a layout the solver found, plus at most fifteen discards, a `show`, and two of `draw`/`pass`/`take`. It omits `resign`.
- Public: the whole `table`, with the signed options when provided, including every discard pile, which tiles each seat took, scores, hand sizes, and the winning layout. A view adds only the viewer's seat and hand, sorted. The stock order and other hands are never projected, and the losers' tiles are not revealed when a hand ends. A drawn id reaches its owner only; after a deal each player's projected event carries only their own new hand.
- **ASSUMED** Discard piles are public in full. Each tile was thrown face up. Pagat limits looking through the two piles that are not next to you, which a client can follow by showing only their top tiles.
- **ASSUMED (engine bounds)** A hand ends without a winner after 500 discards (only reachable when players keep taking discards), and a match ends after 100 hands on the current score.
- **ASSUMED (table practice)** Anyone may resign, also out of turn. The match ends at once and the highest score among the other three wins.
- At the protocol boundary use `sealAction` for private inputs and `eventDigest` for events as in ADR-0002. `finish` is public once committed.

**Integration (G-07)** The rules need four seats and have no seat removal. `apps/web/src/runtime/tiles.ts` lets the dealer's device play bots in the chairs that are empty when a match starts. If a person leaves for good, the match ends without a result. **BLOCKED** Real devices and mobile networks are untested.

## Bot

`chooseAction(view)` uses the player's own view and keeps no memory. It shows the indicator, always finishes when it can (discarding the okey if possible), and never otherwise throws the okey. It values a hand as the larger of two plans: tiles in finished sets plus two-tile waits weighted by how many completing copies are still unseen, or seven pairs, which overtakes at about five pairs. It takes the neighbour's discard if that finishes or improves the kept hand by half a tile's worth, otherwise it draws. Among discards of near-equal value it avoids tiles close to what the next player has taken, and prefers ones close to what they threw.

## Tests

`rules.test.ts` holds the scenarios. `solver.test.ts` compares the solver and the validators with an independent brute force that tries every partition and every face for a wild, on hands of 3 to 8 tiles and on seven pairs. `match.test.ts` covers authority replay with equal checkpoint hashes, the SDK conformance replay, random legal play with tile conservation, both bounds, and twin traces that differ only in hidden tiles.

**MEASURED** Darwin arm64, Node 24.24.0: ten faults planted one at a time (leaked draw, leaked deal, leaked stock, spectator seeing a hand, 13-1-2, lost okey double, unchecked layout, taking from the wrong side, missing group of four, missing 12-13-1) each made `corepack pnpm exec vitest run games/okey` fail.

## Measurements

**MEASURED** On Apple M6, macOS arm64, Node 24.24.0, with `node games/okey/scripts/simulate.mjs 200` (200 whole matches per line-up).

| | Four bots | One bot, three careless players |
| --- | --- | --- |
| Hands played | 1,848 | 2,642 |
| Hands per match, p10 / median / p90 / max | 8 / 9 / 10 / 11 | 10 / 13 / 17 / 24 |
| Discards per hand, p10 / median / p90 / max | 19 / 32 / 47 / 66 | 26 / 49 / 53 / 56 |
| Hands finished / pile empty | 99.13% / 0.87% | 57.72% / 42.28% |
| Won with seven pairs, of all hands | 0.32% | 0.19% |
| Won by discarding the okey | 0 | 0 |
| Indicator shown | 54.33% | 44.28% |

A careless player finishes when it can and otherwise draws and throws a random tile. Against three of them the bot won all 200 matches and 57.38% of all hands. Among four bots the match wins by seat were 25.9, 29.8, 24.7 and 19.6%. No hand hit the discard limit.

**MEASURED** 183,034 decisions of the same run: median 1.53 ms, p99 8.57 ms, maximum 20.27 ms, none above 50 ms. An earlier run of 500 matches (457,728 decisions, same bot) had a single maximum of 114.80 ms with p99 8.78 ms; that run did not record the position. We ASSUME a runtime pause. Phones are not measured (BLOCKED, no device).

The bot never waits for the double: it takes an ordinary win at once, so it almost never finishes by discarding the okey. It also wins with seven pairs rarely. How it compares with people is not measured.
