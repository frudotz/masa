# Batak, rules version 1

**SOURCED (A, B, C, D)** In individual İhaleli Batak four players compete for one contract each deal. Its winner chooses trump. Fixed spades (Koz Maça) and partnerships (Eşli Batak) are separate forms.

## Sources

Accessed 2026-12-29. These are independent published table rules. **BLOCKED** No representative survey of Turkish tables was available. Agreement across descriptions guides the choices below, with disagreements recorded for the owner.

- **SOURCED (A)** [Turkish comparison of the three forms](https://com.com.tr/batak/kurallar)
- **SOURCED (B)** [Auction and scoring rules](https://joker.games/support-center/ihaleli-batak-oyun-kurallari/)
- **SOURCED (C)** [Individual play and compulsory moves](https://zipi.games/rules/batak-card-game/)
- **SOURCED (D)** [Auction, play and scoring options](https://partyvia.com/en/guides/batak-rules-and-bidding-strategy)
- **SOURCED (E)** [Turn order, forced contract and standings](https://rekabet.app/oyunlar/batak)
- **SOURCED (F)** [Deal, raising, overtrumping and ties](https://games.geo.bg/tr/batak)
- **SOURCED (G)** [Maximum bid and alternative redeal](https://gameterrace.com/tr/games/batak)

## Cards and deal

- **SOURCED (A, C, D)** Deal the entire 52-card deck equally, 13 per player. From high to low the ranks are ace, king, queen, jack, ten through two.
- **SOURCED (E, F)** Begin to the dealer's right. Bidding and play go anticlockwise, with the dealer last in the first bidding cycle. The deal moves one place to the right each hand.

## Auction

- **SOURCED (A, B, D, F)** Starting at 5, bid a whole number of tricks up to 13 or pass. Every offer must exceed the standing bid. A pass withdraws that player for the rest of the auction. Continue around the remaining seats until three have passed and someone has bid. **SOURCED (A, D, G)** No higher bid exists after 13. G explicitly closes immediately at 13, which is how the module handles the ceiling.
- **SOURCED (B, E, F)** If all four pass, the first speaker must take the contract for 4. This is the only way to contract for 4.
- **SOURCED (A, C, D, E)** The successful or forced bidder names one of the four suits as trump and leads the first trick.

## Play

- **SOURCED (A, C, D, F)** Each player contributes one face-up card in turn. A trump may be led only after a trump has appeared this hand or when the leader has only trumps. This restriction includes the bidder.
- **SOURCED (A, D, F)** Follow the led suit if possible. Beat the highest card so far whenever possible within that suit. After a non-trump lead has been trumped, any card of the led suit suffices for a player who can follow.
- **SOURCED (A, C, D, F)** When void in the led suit, play trump if possible. Beat any existing trump if able, otherwise play a lower trump. Discard freely only if void in both. When trump itself is led the same obligation to raise applies.
- **SOURCED (A, C, F)** The highest trump wins, or the highest card of the led suit if no trump appeared. That winner leads next. After 13 tricks score the hand.

## Scoring and match end

- **SOURCED (A, B, C, D)** Making the bid earns the actual trick count, including all extra tricks. Falling short costs the bid, regardless of the shortfall. A defender scores one per trick. **SOURCED (A, B)** A defender taking none loses the contract amount. Each penalty applies independently, including on a forced contract.
- **SOURCED (C, E)** Sum each player's scores over 11 hands. Highest total wins. **SOURCED (A, E, F)** Everyone tied for first shares the win.
- **ASSUMED (Masa convention)** As in Pişti any player can resign at any time before match end. All three opponents win immediately. Completed scores stand and an unfinished hand earns nothing. The sources do not establish a common resignation rule.

## House-rule questions for the owner

1. Keep the bidder's choice of trump, or also offer fixed-spade Koz Maça with separate declarations (A, D)?
2. Should Eşli Batak with opposite partners and pooled tricks be a separate game (A, C)?
3. Keep the right-hand opener and forced 4 after four passes (B, E, F)? A starts left and assigns 4 to the dealer. C allows bids from 4. G redeals.
4. Keep compulsory raising and the restriction on leading trump (A, C, F)? D describes switches for these rules.
5. Keep actual tricks and a full bid penalty at zero (A, B)? C also describes zero without penalty, F weights the contract by ten and G penalizes large overtricks.
6. Keep 11 hands (C, E) and shared first place (A, E, F)? A and C also offer 5. B uses a score target with extra play on ties.
7. Keep all legal deals? E redeals if someone lacks any card above ten. That exception is absent from A and C.

## Engine contract

**ASSUMED (implementation)** The hidden module `batak` accepts four distinct player ids in turn order. Optional `first` is the first speaker, default seat 0. Seat numbers increase modulo four. The trusted authority supplies a permutation of 0–51 at creation and for `deal` only. Each seat gets a consecutive block of 13. The suit index is the integer part of id divided by 13 in spades, hearts, diamonds, clubs order. Rank is the remainder plus one, with 1 representing ace.

**ASSUMED (implementation)** Actions are `bid` with numeric `bid`, `pass`, `trump` with `suit`, `play` with `card`, `deal` and `resign`. Any seated player may deal between hands. Only `deal` needs shuffle facts. Other actions require null facts. The bot and `legalActions` omit resignation. An over hand has a points result unless interrupted. A terminal match has an end reason and winner seats.

**ASSUMED (trust boundary)** The public table includes the current bid and bidder, passes, trump, current trick, ordered plays, proved voids, counts and scores. Failing to follow reveals a void in the led suit. Discarding off suit without trump also proves a trump void. A projection adds only the viewer's seat and hand. A projected deal carries only that viewer's cards. Spectators and unknown ids get no cards. A trusted dealer sees the full hands and could bias the shuffle. Keep full events and facts private and use the ADR-0002 action and event protections at integration.

## Bot and tests

**ASSUMED (heuristics)** The bot estimates honors and suit length, bids the smallest affordable raise and names its longest suit. It counts unseen higher cards and trumps from its own hand and public plays, avoids known ruffs, draws trumps as declarer and spends high cards to deny the bidder tricks. Decisions use no persistent memory.

**MEASURED** On macOS arm64 with Node 24.24.0, `corepack pnpm exec vitest run games/batak` passed 33 tests. Coverage includes 1,500 generated legality checks against an independent candidate comparison, 20 random matches with conservation and projected replay, twin traces across initial and subsequent deals, authority checkpoint replay, scoring and 400 seeded matches against random opponents.

## Measurements

**MEASURED** On macOS arm64 with Node 24.24.0, `node games/batak/scripts/simulate.mjs 400` played 400 eleven-hand matches per lineup. Times cover only calls to `chooseAction`.

| Lineup | Bot decisions | Median ms | p99 ms | Max ms |
| --- | ---: | ---: | ---: | ---: |
| Four bots | 255,054 | 0.002792 | 0.005458 | 0.517208 |
| One bot and three random players | 61,793 | 0.002875 | 0.004625 | 0.052708 |

**MEASURED (same run)** The rotating bot seat earned 98.00% of match wins against three uniform legal opponents, splitting ties equally. Random bidding includes offers up to 13 even with weak hands, so these results include the effect of frequent failed contracts. **BLOCKED** No human opponents, phones or slow CI runner were available.
