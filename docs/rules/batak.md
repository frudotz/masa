# Batak, rules version 1

**SOURCED (A, B, C, D)** Batak has three forms, and the table picks one before it plays. In individual İhaleli Batak four players compete for one contract each deal and its winner chooses trump. In Koz Maça spades are always trump and everybody promises tricks. In Eşli Batak partners bid and count together. The sections up to "Scoring and match end" describe İhaleli Batak, the default. "The other two forms" lists what differs.

## Sources

Accessed 2026-12-29. These are independent published table rules. **BLOCKED** No representative survey of Turkish tables was available. Agreement across descriptions guides the choices below, with disagreements recorded for the owner.

- **SOURCED (A)** [Turkish comparison of the three forms](https://com.com.tr/batak/kurallar)
- **SOURCED (B)** [Auction and scoring rules](https://joker.games/support-center/ihaleli-batak-oyun-kurallari/)
- **SOURCED (C)** [Individual play and compulsory moves](https://zipi.games/rules/batak-card-game/)
- **SOURCED (D)** [Auction, play and scoring options](https://partyvia.com/en/guides/batak-rules-and-bidding-strategy)
- **SOURCED (E)** [Turn order, forced contract and standings](https://rekabet.app/oyunlar/batak)
- **SOURCED (F)** [Deal, raising, overtrumping and ties](https://games.geo.bg/tr/batak)
- **SOURCED (G)** [Maximum bid and alternative redeal](https://gameterrace.com/tr/games/batak)
- **SOURCED (H)** [Batak forms and match lengths](https://gamerules.com/rules/batak/)
- **SOURCED (I)** [Turkish encyclopedia article](https://tr.wikipedia.org/wiki/Batak_(oyun))
- **SOURCED (J)** [Eşli Batak at a Turkish game site](https://masa.io/tr/games/eslibatak)
- **SOURCED (K)** [Eşli Batak with the open hand](http://www.cikcik.com/nasiloynanir/batak/BatakOyunu.htm)
- **SOURCED (L)** [Eşli Batak, forced bid and defenders](https://kagitoyna.com/esli-batak-oyna/)
- **SOURCED (M)** [Batak forms compared](https://aegelund.com/batak/)
- **SOURCED (N)** [Koz Maça as played at Turkish tables](https://www.tercihiniyap.net/koz-maca-batak-kurallari-nelerdir-koz-maca-batak-nasil-oynanir-h10542.html)
- **SOURCED (O)** [Koz Maça, who leads](https://a2k0.site/oyun/batak)
- **SOURCED (P)** [Eşli Batak, open hand and defenders](https://www.ciftokey.com/kurallar-ihaleli-batak.htm)
- **SOURCED (Q)** [Eşli Batak, defenders and trump leads](https://kozla.com.tr/oyunlar/esli-batak)

H to Q were read for the options. A page that only names a form is not counted for its rules. **BLOCKED** G could not be reached a second time.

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

## The other two forms

Options are declared in `games/batak/src/options.ts`: `form` is `auction`, `pairs` or `spades`, `hands` is 11 or 5. Everything not named here is as above.

### Koz Maça (`spades`)

- **SOURCED (A, H)** No auction and no pass. Beginning to the dealer's right, everybody promises once, 1 to 13 tricks, without having to exceed anybody. Spades are always trump.
- **SOURCED (A, N, O)** The highest promise leads the first trick. **ASSUMED** Among equal ones the first speaker leads.
- **SOURCED (A, H, N)** Taking at least the promise earns the promise, taking fewer costs it. **SOURCED (A)** Extra tricks earn nothing.
- **SOURCED (N)** Spades may be led only after one has been played, as trumps in the default form.

### Eşli Batak (`pairs`)

- **SOURCED (A, I, J, K)** Partners sit opposite: seats 0 and 2 against 1 and 3.
- **SOURCED (H, I, J, K, L, M)** The lowest bid is 8 for the pair. A partner may be overbid. **SOURCED (E, L, M)** If all four pass, the first speaker plays for 7.
- **SOURCED (E, K, L)** The bidder names trump, then the partner lays their hand open and the bidder plays both hands. The bidder leads from the own hand. **SOURCED (F, I, P)** also open the hand. J lets each partner play.
- **SOURCED (A, C, D, J, L)** Tricks of partners count together. The bidding side earns its tricks, or loses the bid if it falls short. The other side earns its tricks. **SOURCED (A, K, P, Q)** Without any trick it loses the bid.
- Both partners get the same points, so they win or lose together. **ASSUMED (Masa convention)** Who resigns gives the match to the other pair.
- **ASSUMED (Masa convention)** Two people online sit opposite each other, as in Pişti, and are partners against two bots. With three people, the two in seats 0 and 2 are partners and seat 1 has the bot as partner.

### Length

- **SOURCED (C, E, H, I)** 11 hands, or **SOURCED (A, C, H, M)** a short match of 5, in every form. H and I also know 7 and 9.

### Not offered

- **BLOCKED** Eşli Koz Maça: A adds up promises and tricks in one line, K adds up individual scores at the end, and [a third page](https://www.rekoroyun.com/koz-maca-batak.html) describes American Spades with nil and bags to 500. No two sources agree, so the combination cannot be chosen, or even written down.

## Settled questions

- Fixed spades, partners and 5 hands are choices when a table is made (owner decision, 2026-12-29).

## House-rule questions for the owner

1. Keep the right-hand opener and forced 4 after four passes (B, E, F)? A starts left and assigns 4 to the dealer. C allows bids from 4. G redeals.
2. Keep compulsory raising and the restriction on leading trump (A, C, F)? D describes switches for these rules. In Eşli Batak J, L and Q forbid leading trump early, while D, E and P allow it.
3. Keep actual tricks and a full bid penalty at zero (A, B)? C also describes zero without penalty, F weights the contract by ten and G penalizes large overtricks.
4. Keep shared first place (A, E, F)? B uses a score target with extra play on ties.
5. Keep all legal deals? E redeals if someone lacks any card above ten. That exception is absent from A and C.
6. Koz Maça: also allow a promise of no trick at all, worth 50 either way, and tenfold points (I, K, M)? C and D describe a form without promises, in which tricks simply count.
7. Eşli Batak: should defenders be punished below two tricks (E, L, M) and not only at zero? Should 13 promised and made end the match (E, L)? Should each partner play their own cards (J)?

## Engine contract

**ASSUMED (implementation)** The hidden module `batak` accepts four distinct player ids in turn order. Optional `first` is the first speaker, default seat 0. Optional `options` are the house rules. Without them a match has the defaults and exactly the shape it had before there were options. Seat numbers increase modulo four. The trusted authority supplies a permutation of 0–51 at creation and for `deal` only. Each seat gets a consecutive block of 13. The suit index is the integer part of id divided by 13 in spades, hearts, diamonds, clubs order. Rank is the remainder plus one, with 1 representing ace.

**ASSUMED (implementation)** Actions are `bid` with numeric `bid`, `pass`, `trump` with `suit`, `play` with `card`, `deal` and `resign`. In Eşli Batak the bidder is the actor of a `play` from the open hand, and `from` names the hand that is due. Any seated player may deal between hands. Only `deal` needs shuffle facts. Other actions require null facts. The bot and `legalActions` omit resignation. An over hand has a points result unless interrupted. A terminal match has an end reason and winner seats.

**ASSUMED (trust boundary)** The public table includes the current bid and bidder, passes, trump, current trick, ordered plays, proved voids, counts and scores. Failing to follow reveals a void in the led suit. Discarding off suit without trump also proves a trump void. A projection adds only the viewer's seat and hand. A projected deal carries only that viewer's cards. The open hand of Eşli Batak is public from the moment trump is named. Spectators and unknown ids get no other cards. A trusted dealer sees the full hands and could bias the shuffle. Keep full events and facts private and use the ADR-0002 action and event protections at integration.

## Bot and tests

**ASSUMED (heuristics)** The bot estimates honors and suit length, bids the smallest affordable raise and names its longest suit. It counts unseen higher cards and trumps from its own hand and public plays, avoids known ruffs, draws trumps as declarer and spends high cards to deny the bidder tricks. Decisions use no persistent memory. In pairs it counts on two tricks of the partner when bidding, leaves the bid to a partner who holds it, does not beat a partner who is winning unless it must, and plays the open hand as its own.

**MEASURED** On macOS arm64 with Node 24.24.0, `corepack pnpm exec vitest run games/batak` passed 33 tests for İhaleli Batak, and 58 with the other forms. Coverage includes 1,500 generated legality checks against an independent candidate comparison, 20 random matches with conservation and projected replay, twin traces across initial and subsequent deals, authority checkpoint replay, scoring and 400 seeded matches against random opponents.

## Measurements

**MEASURED** On macOS arm64 with Node 24.24.0, `node games/batak/scripts/simulate.mjs 400` played 400 eleven-hand matches per lineup. Times cover only calls to `chooseAction`.

| Lineup | Bot decisions | Median ms | p99 ms | Max ms |
| --- | ---: | ---: | ---: | ---: |
| Four bots | 255,054 | 0.002792 | 0.005458 | 0.517208 |
| One bot and three random players | 61,793 | 0.002875 | 0.004625 | 0.052708 |
| Koz Maça, four bots | 250,400 | 0.002917 | 0.0065 | 0.404 |
| Koz Maça, one bot and three random players | 62,520 | | | 0.0508 |
| Eşli, four bots | 254,813 | 0.002959 | 0.006208 | 0.626 |
| Eşli, a pair of bots against random players | 123,823 | | | 0.0896 |

**MEASURED** The last four rows come from the same command with `spades` or `pairs` as second argument, 400 matches each. Bots keep 80.0% of their contracts in İhaleli Batak, 91.1% in Koz Maça and 67.0% in Eşli Batak. In both new forms they won every match against random players.

**MEASURED (first two rows)** The rotating bot seat earned 98.00% of match wins against three uniform legal opponents, splitting ties equally. Random bidding includes offers up to 13 even with weak hands, so these results include the effect of frequent failed contracts. **BLOCKED** No human opponents, phones or slow CI runner were available.
