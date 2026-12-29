# Pişti, rules version 1

Classic Turkish Pişti for `games/pisti`, following the familiar-games decision. Two players, or four in two fixed partnerships. This is the widely played game, not a house variant; where sources differ the most common rule wins and the difference is listed under House-rule questions. Measurements below cover software players only.

## Sources

All accessed 2026-12-29. There is no official federation rulebook that we found, so these are well-established descriptions, not an authority. No text is copied from the sources.

- **SOURCED (Pagat)** [Pişti](https://www.pagat.com/fishing/pishti.html)
- **SOURCED (TR)** [Pişti, Turkish Wikipedia](https://tr.wikipedia.org/wiki/Pi%C5%9Fti)
- **SOURCED (EN)** [Bastra, English Wikipedia](https://en.wikipedia.org/wiki/Bastra) — the wider family; its main text is used only where it agrees with Pagat and TR on scores

## In one minute

Four cards lie in the middle and the top one is turned up. Play a card of the same rank as the top card, or any jack, to take the whole pile. Taking a pile of exactly one matching card is a pişti worth 10 extra points; a jack taking a lone jack is a double pişti worth 20. Most cards, the ace and jack points, the two of clubs and the ten of diamonds add up at the end of each hand. The last pile goes to the side that captured last. Hands repeat until a side reaches 101, or 151 if the table chose so. With four players, those who sit opposite each other are partners and share everything that is counted.

## Cards and deal

- **SOURCED (Pagat, TR, EN)** A standard 52-card pack. Two players, or four. Each player receives four cards and four more cards lie in the centre pile; only the top centre card is turned face up. When all hands are empty, four more cards are dealt to each player, with no more cards added to the centre, until the pack runs out.
- **SOURCED (Pagat, TR)** If the turned centre card is a jack, further centre cards are turned until a non-jack is on top. If all four centre cards are jacks the hand is redealt in the usual game. **ASSUMED (API design)** A turned jack is covered again under the next card; in the all-jack case the top jack swaps with the first non-jack in the stock, so no fresh permutation is needed to start.
- **SOURCED (Pagat, TR)** Four people normally play in partnerships, partners sitting opposite. Seats 0 and 2 play against 1 and 3. This is the only four-player form here; Pagat also describes four single players, which is left out. With two players each side is one player, and nothing else changes.
- **ASSUMED (orientation)** `players` is in turn order and the dealer positions of the physical game are abstracted away, as in Okey. The first player rotates one seat each hand.

## Play

- **SOURCED (Pagat, TR, EN)** On your turn you play one card face up onto the pile. If its rank matches the top card, or it is a jack, you capture the whole pile including the card you played. Otherwise your card simply becomes the new top card.
- **SOURCED (Pagat)** The side that makes the first capture also gets the cards dealt to the centre. Both of its members may look at them, the other side may not. The other captured cards were all seen face up, and nobody may look through a heap again.
- **SOURCED (Pagat, TR, EN)** When the last cards are played, any cards left in the pile go to the side that captured last. **ASSUMED** If nobody captured in a hand, the leftover pile is scored by nobody and is shown as unclaimed.

## Pişti

- **SOURCED (Pagat, TR)** Capturing a pile of exactly one card by matching its rank scores 10. **SOURCED (Pagat, TR scoring)** A jack capturing a lone jack scores 20. A jack capturing a single non-jack card scores no pişti bonus, and matching a pile of two or more cards scores none either.
- **SOURCED (Pagat)** The capturing card is laid face up in the heap of its side, so that the pişti is remembered. `pistiCards` holds these cards.
- Capturing the opening centre pile can never be a pişti here, because that pile holds four cards. Pagat additionally refuses a pişti for the very last card played in a hand; this version does not, see House-rule questions.

## Scoring

Everything below is counted for a side: one player of two, or two partners of four.

- **SOURCED (Pagat, TR, EN)** Each ace and each jack is worth 1 point, the two of clubs 2 points and the ten of diamonds 3 points — 13 card points in every hand whose piles are all captured.
- **SOURCED (Pagat, TR)** The side that captured the most cards scores 3 more. **SOURCED (Pagat)** On a tie nobody scores the 3. TR instead gives it to the side with more card points on a tie; the no-points rule is chosen here, see House-rule questions.
- **ASSUMED** A pişti made with a point card (ace, two of clubs, ten of diamonds) still scores that card's points in the captured pile, on top of the bonus.
- **SOURCED (Pagat)** The match goes to the first side to reach 151 points at the end of a hand, and both partners win. TR lists 101 as usual and 151 among multiples of ten; EN lists 100, 101 and 151 across the family. The table chooses 101 (default, called usual by TR) or 151 (read on 2026-12-29, see `docs/research/P-12-rule-options.md`). If both sides pass the target in the same hand, the higher score wins; equal scores share the win. **ASSUMED** After 100 hands the match ends on the current score.
- **ASSUMED (table practice)** Anyone may resign, also out of turn. The match ends at once and the other side wins, whatever the score. A partner loses with the one who resigns.

## Left out

**ASSUMED (scope)** None of these is included: four players each for themselves, the bluffing variant (described by both Pagat and TR), a hand falling when one player is dealt three identical cards (TR only), the last-card pişti refusal (Pagat only), and three-player games.

## House-rule questions for the owner

1. Settled 2026-12-29: the match target is a choice at the table, 101 or 151.
2. Pişti on the very last card of a hand: Pagat refuses it; this version counts it. The opening pile needs no rule here because it holds four cards.
3. Majority tie at equal card counts: nobody scores (chosen, Pagat) or the player with more card points scores (TR)?
4. Double pişti (jack on a lone jack, 20): Pagat and TR scoring agree, while some descriptions count only a single pişti or none. Keep 20?
5. Centre jacks: cover and turn the next card (chosen, Pagat and TR), or return jacks to the pack and replace them (EN main text)?
6. A dealt hand holding three identical cards falling at once (TR)? Not modelled.
7. Deck-cutting rituals, tally marks and the physical redeal of an all-jack centre are presentation or API details, not rules.

## Engine contract

- `pisti` is a hidden GameModule. `create(config, order)` takes a fresh permutation of the ids 0 to 51 from the authority. `config` is `players` (two, or four with partners on seats of the same parity, see `sideOf`), optional `first` and optional `options` (`target`: 101, the default, or 151). `target` beside them sets another score for tests. As with color-cards, the dealer is a `TrustedDealer`: it can see hands and bias a shuffle.
- One match is the whole countdown to the target. After a hand, `view.table.phase` is `over` and anybody may submit `{ type: 'deal' }`; `needsShuffle(action)` is true for it, and the authority then supplies a new permutation as facts. A further batch of four cards inside a hand comes from the stock and needs no facts. All other facts are null. Never accept a shuffle from a player.
- Ids 0 to 51 are the standard deck: suit `id / 13`, rank `id % 13 + 1`. Helpers: `cardPoints`, `points`, `isJack`, `rankOf`, `suitOf`.
- Intents: `{ type: 'play', card }`, `deal`, `resign`.
- `legalActions(view)` lists every card in the hand of the player to move, or a single `deal` between hands. It omits `resign`.
- By side, as arrays of two: `scores`, `capturedCounts`, `pistiCards`, and everything in `result`. `lastCaptor` is a side. `sizes`, `turn`, `first` and `end.winners` are seats, so two partners are two winners.
- Public: scores, hand sizes, stock count, pile top card and pile size, captured counts, the cards that made a pişti in this hand, the side that captured last, and every card seen face up this hand (`faceUp`, starting with the turned centre card). `faceUpPiles(table)` works out from this order which open cards lie in the pile and in each heap. Captured piles are revealed in `table.result` when the hand is scored.
- Secrecy: a view adds only the viewer's seat, hand, and — for both seats of the side that captured the first pile — `known`, the hidden centre cards they may look at in the real game. Other hands, the stock order, hidden centre cards of other viewers, remaining pile cards under the top card, and unrevealed captured piles are never projected. Projected events carry captured cards and revealed centre cards only to the capturing side; a fresh batch or hand reaches its owner alone.
- At the protocol boundary use `sealAction` for private inputs and `eventDigest` for events as in ADR-0002. A played card is face up once played.

**Integration (G-10)** The table is `apps/web/src/games/pisti`. `apps/web/src/runtime/pisti.ts` deals through the shared trusted dealer with its own hash domain `pisti-view`. Two people online play the two-player game; with three people the dealer's device plays a bot in the fourth chair. If somebody leaves for good, the match ends without a result. Every guest recomputes the turn, sizes, pile, captures, pişti cards and stock from the public plays, and the points of a hand from the revealed heaps. It cannot check the hidden cards themselves: the turned centre card, the order of the stock and the hands are the dealer's word, and the dealer's device could see them all. **BLOCKED** Real devices and mobile networks are untested.

## Bot

`chooseAction(view)` uses the player's own view only and keeps no memory between calls: everything it remembers (its hand, every face-up card this hand, and centre cards its side took) is in the view. It always takes a pişti or double pişti, takes a pile with a jack when the pile is worth it and keeps jacks otherwise, captures on a matching rank, and when it must add a card it estimates the next player's chance (always an opponent, so a capture by the partner is never counted as a loss) of holding an unseen copy of that rank — including unseen jacks — and avoids leaving a single matchable card standing, prefers ranks whose other copies are all seen, and keeps point cards while they can be taken. In the last batch it values a card that nobody can take any more for the side that captured last.

## Tests

`rules.test.ts` holds scenario tests for the deal, the turned-jack centre, captures, pişti and double pişti, the look at the centre for the first side to capture, partners' shared heap, score and win, mid-hand batches, hand-close scoring (last pile, unclaimed pile, majority tie, match target), next-hand deals, resignations and malformed actions. `match.test.ts` covers authority replay with equal checkpoint hashes for two and four players, the SDK conformance replay, fast-check random legal play with card conservation and view reduction, secrecy twins for hidden centre cards, other hands and stock order, random matches ending, the seeded bot-versus-random comparison, and bot decision timing.

## Measurements

**MEASURED** On macOS arm64, Node 24.24.0, with `node games/pisti/scripts/simulate.mjs 400` (400 whole matches per line-up). Matches are won by a side. In the last row one player of two, or two partners of four, are bots, on alternating sides.

| | Two players | Four players |
| --- | --- | --- |
| All bots: hands per match p10 / median / p90 / max | 8 / 10 / 12 / 15 | 7 / 10 / 12 / 15 |
| All bots: match wins by side % | 46.1 / 53.9 | 51.0 / 49.0 |
| Bots against random play: bot match win % | 99.8 | 100.0 |

A random player picks any legal card at random (and deals between hands). The seeded test in `match.test.ts` plays the same comparison over 400 two-player matches and requires the bot to win more than 80%.

**MEASURED** 550,521 decisions from the same run: median 0.001 ms, p99 0.001 ms, maximum 0.257 ms, none above 5 ms. The bot scores at most four cards per decision. Phones are not measured (BLOCKED, no device).

How the bot compares with people is not measured.
