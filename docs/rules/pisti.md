# Pişti, rules version 1

Classic Turkish Pişti for `games/pisti`, following the familiar-games decision. Two players, or four players each for themselves. This is the widely played game, not a house variant; where sources differ the most common rule wins and the difference is listed under House-rule questions. Measurements below cover software players only.

## Sources

All accessed 2026-12-29. There is no official federation rulebook that we found, so these are well-established descriptions, not an authority. No text is copied from the sources.

- **SOURCED (Pagat)** [Pişti](https://www.pagat.com/fishing/pishti.html)
- **SOURCED (TR)** [Pişti, Turkish Wikipedia](https://tr.wikipedia.org/wiki/Pi%C5%9Fti)
- **SOURCED (EN)** [Bastra, English Wikipedia](https://en.wikipedia.org/wiki/Bastra) — the wider family; its main text is used only where it agrees with Pagat and TR on scores

## In one minute

Four cards lie in the middle and the top one is turned up. Play a card of the same rank as the top card, or any jack, to take the whole pile. Taking a pile of exactly one matching card is a pişti worth 10 extra points; a jack taking a lone jack is a double pişti worth 20. Most cards, the ace and jack points, the two of clubs and the ten of diamonds add up at the end of each hand. The last pile goes to whoever captured last. Hands repeat until somebody reaches 151.

## Cards and deal

- **SOURCED (Pagat, TR, EN)** A standard 52-card pack. Two players, or four. Each player receives four cards and four more cards lie in the centre pile; only the top centre card is turned face up. When all hands are empty, four more cards are dealt to each player, with no more cards added to the centre, until the pack runs out.
- **SOURCED (Pagat, TR)** If the turned centre card is a jack, further centre cards are turned until a non-jack is on top. If all four centre cards are jacks the hand is redealt in the usual game. **ASSUMED (API design)** A turned jack is covered again under the next card; in the all-jack case the top jack swaps with the first non-jack in the stock, so no fresh permutation is needed to start.
- **ASSUMED (orientation)** `players` is in turn order and the dealer positions of the physical game are abstracted away, as in Okey. The first player rotates one seat each hand.

## Play

- **SOURCED (Pagat, TR, EN)** On your turn you play one card face up onto the pile. If its rank matches the top card, or it is a jack, you capture the whole pile including the card you played. Otherwise your card simply becomes the new top card.
- **SOURCED (Pagat, TR)** Whoever makes the first capture may look at the centre cards. In this version that is the individual capturer only; partners are a later option (see House-rule questions).
- **SOURCED (Pagat, TR, EN)** When the last cards are played, any cards left in the pile go to the last player who captured. **ASSUMED** If nobody captured in a hand, the leftover pile is scored by nobody and is shown as unclaimed.

## Pişti

- **SOURCED (Pagat, TR)** Capturing a pile of exactly one card by matching its rank scores 10. **SOURCED (Pagat, TR scoring)** A jack capturing a lone jack scores 20. A jack capturing a single non-jack card scores no pişti bonus, and matching a pile of two or more cards scores none either.
- Capturing the opening centre pile can never be a pişti here, because that pile holds four cards. Pagat additionally refuses a pişti for the very last card played in a hand; this version does not, see House-rule questions.

## Scoring

- **SOURCED (Pagat, TR, EN)** Each ace and each jack is worth 1 point, the two of clubs 2 points and the ten of diamonds 3 points — 13 card points in every hand whose piles are all captured.
- **SOURCED (Pagat, TR)** The player who captured the most cards scores 3 more. **SOURCED (Pagat)** On a tie nobody scores the 3. TR instead gives it to whoever has more card points on a tie; the no-points rule is chosen here, see House-rule questions.
- **ASSUMED** A pişti made with a point card (ace, two of clubs, ten of diamonds) still scores that card's points in the captured pile, on top of the bonus.
- **SOURCED (Pagat)** The match goes to the first player to reach 151 points at the end of a hand. TR lists 101 as usual and 151 among multiples of ten; EN lists 100, 101 and 151 across the family. 151 is chosen here, see House-rule questions. If several players pass the target in the same hand, the highest score wins; equal highest scores share the win. **ASSUMED** After 100 hands the match ends on the current score.
- **ASSUMED (table practice)** Anyone may resign, also out of turn. The match ends at once and the highest score among the others wins.

## Left out

**ASSUMED (scope)** None of these is included: partners in four-player games, the bluffing variant (described by both Pagat and TR), a hand falling when one player is dealt three identical cards (TR only), the last-card pişti refusal (Pagat only), and three-player games.

## House-rule questions for the owner

1. Match target: 151 (chosen, Pagat) or 101 (TR's usual figure)?
2. Pişti on the very last card of a hand: Pagat refuses it; this version counts it. The opening pile needs no rule here because it holds four cards.
3. Majority tie at equal card counts: nobody scores (chosen, Pagat) or the player with more card points scores (TR)?
4. Double pişti (jack on a lone jack, 20): Pagat and TR scoring agree, while some descriptions count only a single pişti or none. Keep 20?
5. Partners for four players (opposite seats scoring together, as Pagat and TR describe as normal)? This version is everyone for themselves; partners would change scoring, the first-capture look at the centre cards, and the last-pile rule.
6. Centre jacks: cover and turn the next card (chosen, Pagat and TR), or return jacks to the pack and replace them (EN main text)?
7. A dealt hand holding three identical cards falling at once (TR)? Not modelled.
8. Deck-cutting rituals, tally marks and the physical redeal of an all-jack centre are presentation or API details, not rules.

## Engine contract

- `pisti` is a hidden GameModule. `create(config, order)` takes a fresh permutation of the ids 0 to 51 from the authority. `config` is `players` (two or four), optional `first` and optional `target` (default 151). As with color-cards, the dealer is a `TrustedDealer`: it can see hands and bias a shuffle.
- One match is the whole countdown to the target. After a hand, `view.table.phase` is `over` and anybody may submit `{ type: 'deal' }`; `needsShuffle(action)` is true for it, and the authority then supplies a new permutation as facts. A further batch of four cards inside a hand comes from the stock and needs no facts. All other facts are null. Never accept a shuffle from a player.
- Ids 0 to 51 are the standard deck: suit `id / 13`, rank `id % 13 + 1`. Helpers: `cardPoints`, `points`, `isJack`, `rankOf`, `suitOf`.
- Intents: `{ type: 'play', card }`, `deal`, `resign`.
- `legalActions(view)` lists every card in the hand of the player to move, or a single `deal` between hands. It omits `resign`.
- Public: scores, hand sizes, stock count, pile top card and pile size, captured counts, each seat's pişti bonuses in this hand, the last capturer, and every card seen face up this hand (`faceUp`, starting with the turned centre card). Captured piles are revealed in `table.result` when the hand is scored.
- Secrecy: a view adds only the viewer's seat, hand, and — for the seat that captured the first pile — `known`, the hidden centre cards that seat may look at in the real game. Other hands, the stock order, hidden centre cards of other viewers, remaining pile cards under the top card, and unrevealed captured piles are never projected. Projected events carry another player's captured cards or revealed centre cards only to the capturing player; a fresh batch or hand reaches its owner alone.
- At the protocol boundary use `sealAction` for private inputs and `eventDigest` for events as in ADR-0002. A played card is face up once played.

**Integration (G-10)** The rules package only: no table, runtime or catalog wiring is included. **BLOCKED** Real devices and mobile networks are untested.

## Bot

`chooseAction(view)` uses the player's own view only and keeps no memory between calls: everything it remembers (its hand, every face-up card this hand, and centre cards it saw as first captor) is in the view. It always takes a pişti or double pişti, takes a pile with a jack when the pile is worth it and keeps jacks otherwise, captures on a matching rank, and when it must add a card it estimates the next player's chance of holding an unseen copy of that rank — including unseen jacks — and avoids leaving a single matchable card standing, prefers ranks whose other copies are all seen, and keeps point cards while they can be taken.

## Tests

`rules.test.ts` holds scenario tests for the deal, the turned-jack centre, captures, pişti and double pişti, the first captor's look at the centre, mid-hand batches, hand-close scoring (last pile, unclaimed pile, majority tie, match target), next-hand deals, resignations and malformed actions. `match.test.ts` covers authority replay with equal checkpoint hashes for two and four players, the SDK conformance replay, fast-check random legal play with card conservation and view reduction, secrecy twins for hidden centre cards, other hands and stock order, random matches ending, the seeded bot-versus-random comparison, and bot decision timing.

## Measurements

**MEASURED** On this machine (Darwin arm64, Node 24), with `node games/pisti/scripts/simulate.mjs 400` (400 whole matches per line-up, bot seats rotating):

| | Two players | Four players |
| --- | --- | --- |
| All bots: hands per match p10 / median / p90 / max | 8 / 10 / 12 / 15 | 14 / 17 / 21 / 24 |
| All bots: match wins by seat % | 45.4 / 54.6 | 21.8 / 24.1 / 25.3 / 28.9 |
| One bot against random play: bot match win % | 99.8 | 97.8 |

A random player picks any legal card at random (and deals between hands). The seeded test in `match.test.ts` plays the same comparison over 400 two-player matches and requires the bot to win more than 80%.

**MEASURED** 714,650 decisions from the same run: median 0.001 ms, p99 0.001 ms, maximum 0.305 ms, none above 5 ms. The bot scores at most four cards per decision. Phones are not measured (BLOCKED, no device).

How the bot compares with people is not measured.
