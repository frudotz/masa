# Renk Kartları (working title), version 1

ASSUMED design contract for `games/color-cards`, following the familiar-games decision and ADRs 0002, 0003 and 0005. One round for two to six players. Measurements below cover software players only.

## In one minute

Empty your hand first. Match the active colour or the top card's number or action. A wild lets you pick the colour. You can always choose to draw instead. If a play leaves you with one card, announce it with the play. A rival who catches an omission makes you draw two.

## Sources

- **SOURCED (accessed 2026-12-29)** [Printed rules and stacking variants](https://en.wikipedia.org/wiki/Uno_(card_game)) and [table rules](https://oyunkurallari.org/kart-oyunlari/uno-oyunu-nasil-oynanir/).

## Deal and turns

- Red circle, yellow triangle, green square, blue diamond. Each family has one zero, two of every number from 1 through 9 and two each of skip, reverse and draw two. Add four plain wilds and four wild draw fours. Each physical copy has its own ID, 0 through 107.
- Deal seven clockwise, one at a time starting at seat zero. Turn cards onto the discard pile until a number shows. Earlier cards stay underneath without taking effect. Seat zero starts in increasing seat order.
- Play one matching card. A wild needs a named colour. A draw four is legal only if your whole hand lacks the active colour. Matching numbers and actions in other colours do not block it. The dealer checks privately. There is no challenge.
- Drawing takes one card even if you could play. You may play only that new card or pass. Every successful draw opens this same decision, including a forced pass, so the public turn state cannot reveal whether the draw matched. A client can submit the forced pass. With nothing to draw the turn ends immediately.
- Skip jumps over the next active seat. Reverse changes direction and, with two players, skips the other seat. Draw two and draw four give the next active seat that many cards and skip it in the same entry. **ASSUMED (default)** `stack=no`. With `stack=yes`, answer +2 with +2 or +4 with +4 and pass the sum on, or draw the sum and lose the turn. Use the ordinary +4 restriction for every reply, using the currently named colour. The dealer still validates in private. The table is told the debt, without seeing whether the next player can answer it. The usual catch window is independent of the debt. A departure passes the debt to the next active seat if it was the departing seat's turn.
- Refill only when needed. Keep the current top, including a penalty card just played. Shuffle the rest of the discards and finish drawing from those. Take as many as exist.
- Include `announce: true` when a play leaves one card. Otherwise any active rival can catch before the next turn's first action, even if the original player gets another turn. The first committed catch closes the window and leaves the turn unchanged. A draw closes the window before the draw decision. No timestamps or reaction timer. An unrelated departure leaves the window open.

## Ending and bound

Apply a final penalty before scoring, including any accumulated debt when the last card is +2 or +4. At the turn limit, score the cards actually held and close any pending debt. An empty hand wins immediately. Report just the sum left in other active hands. Numbers count at face value, coloured actions count 20, either wild counts 50. No cumulative score. A sole survivor wins. After 1,000 completed turns the lowest active hand total wins, with every equal minimum sharing. These latter endings have no score.

A normal turn uses at most two entries (draw then play or pass). A skipped seat needs no separate entry. Each play opens at most one catch and a catch cannot open another. Each resignation removes a player from contention permanently, and each certified removal permanently reduces membership. For n starting seats this gives **at most 3 × 1,000 + (n − 1) + (n − 2) entries**, at most 3,009. Ending during a draw decision cannot add a turn beyond the limit because reaching the limit already ends the match. This counts accepted game entries, excluding genesis, retries and room messages. It bounds log growth even if nobody ever plays a card. Stacking uses the same entries and a penalty draw completes one turn. The debt is bounded by four times the turn limit, even if a catch recycles a draw card, and the draw is limited by the physical cards available.

## Dealer and integration contract

Before ready, show “Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.” The host is the TrustedDealer. It can inspect hands or bias a shuffle. There is no post-match opening or audit.

- `colorCards` is a hidden GameModule. ASSUMED integration convention: put the fixed dealer first in `players`. The authority supplies a fresh CSPRNG permutation of all 108 IDs at creation and whenever `needsShuffle(state, validatedAction)` is true. Restrict the new order to eligible discards. Other facts are null except for a certified removal. Never accept shuffle input from a player.
- Intents are `play` with card ID, optional announcement and colour for wilds, `draw`, `pass`, `catch`, `resign` and dealer-only `remove-seat` with a guest seat. Only the submitting player receives a validation error. An invalid draw four produces the same illegal-action code as other illegal plays. No rejected play enters the log.
- Public table fields include signed `options` when provided, a nonzero `pendingDraw` only while debt is owed, and player order, seat status, hand sizes, top ID, active colour, direction, turn seat, completed turns, draw decision flag, catchable seat and ending. Projected events include the new table, actor seat, accepted action and draw recipient. A played card is now face up. The winner and single score can imply information about remaining cards, especially a lone card. No individual hand totals are sent.
- A player view adds only that seat and hand. The last ID is the fresh draw during its decision. Only the recipient gets IDs in the event's `drawn` field. Spectators get an empty hand and no drawn IDs. Compute `legalActions` locally from the viewer's own view. It lists ordinary decisions with announcement enabled, excluding exits. Never transmit legal lists, their lengths, pile order, full events, receipts, seeds, engine hashes or dealer checkpoints to guests.
- At the protocol boundary use `sealAction` for private inputs and hidden `eventDigest` for events, each with independent fresh 32-byte salt. Keep openings private. Deliver only the recipient's projected snapshot, commits and view hashes over its private channel. Resume from that view and projected tail, or request a fresh view. The same restrictions apply to logs, caches, the end screen and a new deal.
- Resigning returns the whole hand face down under the stock. A resigned seat stays a signing member. A certified guest departure with at least three members uses the same hand rule and requires the matching `{ removed: seat }` fact. The coordinator must verify certification before supplying it. Skip inactive seats. If the departing seat was playing its turn, advance and clear the draw decision. Otherwise preserve the turn.
- No dealer change. For dealer loss or a two-member disconnect the room pauses for up to 120 seconds and abandons without a result on timeout. Reconnection and certification live outside the rules. Resigning as host still requires keeping the dealer connected.

## Hand-derived vectors

| Position in seat order A, B, C unless stated | Expected |
| --- | --- |
| Opening skip, wild draw four, reverse, red 7 | Red 7, A starts clockwise |
| Red 0, A has yellow 0 and yellow 1 | Yellow 0 matches, yellow 1 fails |
| Red skip, A plays yellow skip | C next, yellow active |
| A reverses with three, then separately with two seats | C next with three, A again with two |
| A draws red 2 holding red 1 on red 0 | Only red 2 or pass |
| Yellow chosen, A draws a four holding yellow 1 | Only pass |
| A plays a legal four naming blue, B has a draw two | B gains four, C plays on blue |
| A plays down to one without announcing, C catches then B catches | A gains two once, B still plays |
| Stock [3], discards [4,1,0] bottom to top, A plays ID 23, descending shuffle | B takes 3 and 4, stock [1,0], top 23 |
| A finishes with draw two, B holds 9 and a wild, draws two ones | A wins 61 |
| Limit with totals 1, 1, 2 | A and B share |
| A draws, B leaves with certification | B's cards go under stock, A keeps its decision |

## Bot

`chooseAction(view)` takes a catch first. Otherwise it plays if possible, choosing the highest score in hand order. Each other card of the resulting colour adds four to the score. Coloured cards add their point value, a plain wild subtracts five and a draw four adds zero. Ties between colours follow deck order. The bot announces, draws or passes as needed. There is no memory or access to the dealer's other hands.

## Measurements

MEASURED on Darwin arm64, Node 24.24.0, with `node games/color-cards/scripts/simulate.mjs 6000`. Each row covers 6,000 all-bot matches and another 6,000 with one bot rotating evenly against random players. Both use the same starting seed schedule. Random players uniformly choose among legal plays including colour choices, always announce and only draw or pass when forced.

| Seats | All-bot turns p10 / median / p90 / max | Choice | All-bot wins by seat, % | One bot win rate |
| --- | --- | --- | --- | --- |
| 2 | 13 / 27 / 64 / 213 | 70.79% | 52.10 / 47.90 | 58.70% |
| 3 | 19 / 35 / 66 / 238 | 74.92% | 35.07 / 32.22 / 32.72 | 40.97% |
| 4 | 24 / 41 / 75 / 183 | 76.52% | 27.22 / 24.32 / 24.32 / 24.15 | 30.05% |
| 5 | 29 / 48 / 84 / 183 | 77.59% | 22.62 / 20.02 / 19.60 / 18.38 / 19.38 | 23.33% |
| 6 | 33 / 54 / 93 / 223 | 78.39% | 19.27 / 17.18 / 16.15 / 15.43 / 16.37 / 15.60 | 20.05% |

MEASURED in those runs, choice counts turns starting with a legal play alongside drawing. Wins split shared credit. The first seat won most often in every all-bot group. No limit hits in 60,000 matches. The longest took 281 turns with one bot against one random player.

MEASURED on the same environment with `corepack pnpm exec vitest run games/color-cards`. The suite includes 100 generated traces, five full authority replays and twin traces for six seats and a spectator. In temporary copies, running Vitest on each copy caught eight of eight separate changes. They exposed draws, exposed a hand to spectators, inverted draw-four legality, broke two-seat reverse, allowed repeated catches, recycled the top, lost a departed hand or omitted the final penalty from scoring.

## Phone layout and accessibility

ASSUMED interaction sketch for a later client.

```text
+--------------------------------+
| Sıra sende  →     [Menü]       |
| B  3 kart     C  1 kart        |
|                   [Yakala]     |
| Üstte    Mavi ◇ 7              |
| [Kart çek]     [Pas geç]       |
| Elin   Kırmızı ○ 7   Sarı △ 2  |
| [Tek kart de]     [Oyna]       |
+--------------------------------+
```

Pair colour names with fixed shapes and text labels. Offer keyboard navigation, tap selection, a named colour picker for wilds and confirmation that combines the announcement with the play. Keep catch reachable out of turn. Announce direction, turn, public plays and hand sizes in a live region. Read a draw privately to its owner. Use a separate private error message. Keep rival cards out of the DOM and accessibility tree. No drag, motion or timing cue is essential.

BLOCKED for this package alone: network, browser cache, DOM and real-device verification require a connected client. No UI or transport is included.
