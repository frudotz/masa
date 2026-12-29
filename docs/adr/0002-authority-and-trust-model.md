# ADR-0002: Authority and trust model

Status: Proposed, revision 8 (Okey, Pişti, Batak and 101 Okey, sections 5b to 5e). Date: 2026-12-28. Revision 1 is in git history (`6404dd3`). Changed after `docs/research/R-04-review.md`; finding ids in brackets.

## Assumptions
Private rooms of friends, no ranking or money. At most one seat runs a modified client. The room's Durable Object (DO) and the static host are honest: the project operates them. A host is also a player.

## Decision

### 1. Keys and signatures [A1, K1]
- Each seat creates one non-extractable P-256 key **per room session**, not per match, and registers it over its authenticated socket. The key survives reconnects; only the socket generation changes. A seat that lost its key cannot sign on in a running match [N8].
- The DO signs the roster: seat, session generation, key. Every seat signs the same START hash, which binds match id, roster, game, rules version and settings.
- Signed input is canonical and typed: kind, room, START hash, epoch, seat, revision, action id, hash of the previous entry, payload. A vote covers the full entry hash, never only an action id.
- An entry names the player whose action it carries (`actor`). Without that player's signed action, `actor` and `input` are null, and seats must check that the rules allow an entry nobody asked for.
- In hidden-information games the entry carries only salted digests (`eventDigest`, `sealAction`). The 32-byte salt is fresh per value and stays with its owner. One exception: the dealer of color-cards, okey, okey-101, pisti and batak certifies the move and the public table under a salt that every seat gets, and every guest recomputes it. All votes therefore cover the same public table, and two guests cannot be shown different ones. Engine entry and state hashes are never published there: with few unknown cards they can be guessed.
- The host can stall. It cannot invent another player's move.

### 2. Per game

| Game | Authority | Hidden from | Not prevented |
|---|---|---|---|
| race-board, checkers, chess | host, every entry replayed and signed by all seats | nobody | stalling, chess clock claims |
| fleet | each player holds their own layout | the opponent | a false answer is found only at the end; where a hit brings another shot it also moves the turn until then |
| color-cards | host deals (`TrustedDealer`) | other guests, **not the host** | host peeking or stacking the deck |
| okey | host deals and plays the bots | other guests, **not the host** | host peeking, stacking the tiles, or playing a bot with all hands in sight |
| pisti | host deals and plays the bot | other guests, **not the host** | the same as in okey |
| batak | host deals and plays the bots | other guests, **not the host** | the same as in okey |
| okey-101 | host deals and plays the bots | other guests, **not the host** | the same as in okey; also false rack points of bots and of the dealer |

### 3. Dice [A2, A3]
One commitment per roll. The entry before a roll carries the authority's `H(domain, START, k, secret_k)`. The roller sends a signed nonce; if the authority rolls, the next seat in fixed order does. The authority opens `secret_k`, and the result is derived by rejection sampling. A second nonce for the same `k` and attempt is refused.
If the authority leaves before opening, the match pauses. On return it must open the same secret. If it does not return, it is out of this match for good. A result already opened in the chosen base stands. Only an unopened roll gets a new attempt, marked with the new epoch: the new authority's commitment is committed first, then one fresh nonce comes from the next seat in fixed order that is not the authority. If the authority and the contributor both stay through a change of members, the commitment and the nonce stay too: nobody gets a second try at a roll. For the same reason the authority works out the roll itself, stores the draft entry that contains it, and only then sends `secret_k`: every later base then contains a roll that anyone could know. Old nonces are never reused in a new attempt [N6]. A leaver can therefore void one roll, at the price of leaving. A game that throws two dice at once (Tavla) takes both from the one opened commitment: the second is derived under attempt 0, which no real attempt uses, so the two hash inputs always differ. The R-05 variant with all seats contributing is not used: more round trips, same abort limit.

### 4. Fleet [A4, A5]
- Before play both players sign one salted commitment to their whole layout, ships included.
- Answers "miss", "hit" and "sunk" are signed claims. At the end **both** open layout and salt to each other, and both clients replay every shot.
- The end is a win claim, a resignation or no targets left. The result counts only if both layouts are valid **and** the replay confirms every signed answer and turn. At the first wrong answer the replay continues with the true answer only as far as the signed shots prove an end; otherwise there is no result, and the false answer is shown [N7]. One invalid layout: the valid side wins if its win is proven, otherwise no result. Refusal or timeout (120 s): "not verified".
- Revision 1 caught a false answer at once through one commitment per cell. That is dropped as disproportionate among friends; it can return without changing the rules module.

### 5. Color-cards [A6, A7]
Plain trusted dealer with a CSPRNG shuffle and per-viewer projection. After a guest removal under ADR-0003, the same dealer returns the hand face down under the stock. Every seat checks the public change against the opened epoch before voting. **No post-match audit:** revealing the seed would show every hand to everybody. We claim no verifiable shuffle. A DO dealer stays behind `DealerPort` for later; it would cost about 300 matches per day of the free quota (R-06).

### 5b. Okey
The same trusted dealer as in section 5, with its own hash domain `okey-view` for the per-viewer digests. The game always has four seats. Every device works out the bots' seats from the certified START roster, so no message names them.
- The dealer enters a bot's move without an ACTION. A guest accepts such an entry only for a bot that is on turn, and never a deal or a resignation. An entry can therefore never stand for a person who did not sign.
- Every guest checks that the public table follows from the move, that its own tiles follow from the event, and that no tile lies in two places. A finish is checked from the laid-out sets.
- The bot gets its own projection only. A modified dealer could still choose its moves with all hands in sight; this is the trust the players already place in the dealer.
- Nobody else can show, throw or finish with a tile that the guest holds or sees elsewhere.
- **Not prevented:** a modified dealer can let a bot finish with tiles that no guest can place, such as tiles of the pile or of the other bot. It could reach the same by stacking the deal.
- A person who does not return ends the match without a result. No bot takes over: the dealer's device would then see and play that person's tiles.

### 5c. Pişti
The same trusted dealer and the same rule for a bot's moves as in section 5b, with the hash domain `pisti-view`. Two people play without a bot; three or four sit at a table of two pairs.
- Every guest recomputes the move from the rules: turn, hand sizes, pile, captured cards, pişti points and new cards. At the end of a hand the heaps lie open, and the guest checks that they hold the whole pack and counts the points itself.
- Nobody else can play a card that the guest holds or has already seen.
- **The dealer's word:** the turned card of a new hand, the order of the stock and the three hidden cards in the middle, until the heaps are opened.

### 5d. Batak
The same trusted dealer, with the hash domain `batak-view` and always four chairs.
- Every guest recomputes the auction, trump, tricks and points. All cards are played face up, so nothing public is the dealer's word.
- After each move the guest checks that some deal still explains all plays: nobody may later play a card that would have been compulsory earlier, and the unseen cards must be able to fill the other hands.
- The dealer still knows all hands. It can stack the deal or choose a bot's bid and card with that knowledge.
- The chosen form and number of hands are part of the settings in START, which every seat signs. Unknown, missing or extra values end the start. A guest's "Ready" is for the terms on its screen; when the host changes a rule, every "Ready" is void.
- In pairs the bidder's partner lays their hand open. Each guest checks its size, that the cards lie nowhere else and that some deal still explains all plays. The partner checks that it is exactly their own hand.

### 5e. 101 Okey
The same trusted dealer and the same rule for a bot's moves as in section 5b, with the hash domain `okey-101-view`. Always four seats; two to four people online, bots in the empty chairs.
- Every guest recomputes the public outcome of each move from the rules: turn, rack sizes, laid sets, who has opened and how, fines, the number of tiles in the pile, scores and the end of a hand.
- No tile may lie in two places. Nobody else can play a tile that the guest holds or sees elsewhere.
- At the end of a hand the racks stay closed. The guest checks exactly: its own points, the charge of everybody who has not opened, the winner's credit, all fines and the totals. The points of another opened loser only have to be possible with the tiles the guest has not seen.
- **The dealer's word:** the indicator and the order of the pile; the rack points of other opened losers within that range; that a bot held the tiles it lays. Each rack is checked for itself, so two of them could claim the same unseen okey. Every person checks their own points and all sign one table, so false points are possible for the bots and for the dealer alone.

### 6. Text before "Ready"
- color-cards: "Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir."
- okey: "Taşları oda kurucusunun cihazı karıştırır. Kurucu isterse herkesin taşlarını görebilir."
- fleet: "Filonun yeri maç bitene kadar cihazında kalır. Maç sonunda iki yerleşim karşılaştırılır."
- Never "cheat-proof", "secure shuffle" or "fair play guaranteed".

## Consequences
Matchmaking with strangers needs `ServerAuthority` and a new ADR. Secrecy tests must include end and rematch screens, and look for data that lets a guest reconstruct a hand, not only for card ids.
