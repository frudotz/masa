# ADR-0002: Authority and trust model per game

Status: Proposed. Date: 2026-12-28. Owner: R-04. Evidence labels and sources: `docs/research/R-04-threat-model.md`.

## Context

The network is a host-star over WebRTC. The host is also a player, so "trust the host" means "trust one opponent".
Players are friends in private rooms. The MVP has no ranking, prizes or money. The plan's `TrustedDealer` mode does not
fit a two-player hidden-information game, because the dealer would be the opponent.

## Decision

### 1. Every seat has a match key

- At match start each seat creates a non-extractable ECDSA P-256 key. The public keys are part of the START entry.
- Every action, ACK and chat line is signed by its seat. The authority relays the signed bytes unchanged.
- The authority signs the entries only it can create: commits, dice openings, deals, clock values.
- Consequence: a host can delay, drop or reorder, but cannot invent another player's move.

### 2. Mode per MVP game

| Game | Mode | Who knows secrets | What clients verify | What stays unverifiable |
|---|---|---|---|---|
| race-board | `PeerAuthority` | nobody | signed actions, legality, replay, dice (section 3) | host + roller collusion, stalling |
| checkers | `PeerAuthority` | nobody | signed actions, legality, replay | stalling |
| chess | `PeerAuthority` | nobody | same | clock values are the host's claim |
| fleet | `OwnerHeldSecret` (new) | each player, own layout only | every hit or miss when it is answered | layout legality until the final reveal |
| color-cards | `TrustedDealer` (host), auditable | host sees all hands | shuffle and deal, after the match | the host peeking |

`GameManifest` gets `authorityMode` with these values plus `LocalAuthority` and `ServerAuthority`.

### 3. Dice

- Online `PeerAuthority`: commit plus nonce.
  1. In START every seat publishes the tip of its own hash chain, so any later authority is already committed.
  2. The roller sends a signed `ROLL{k, nonce}`. If the host rolls, the next connected seat supplies the nonce.
  3. The authority opens its preimage `p_k`. Result: `H("dice/v1", matchId, k, p_k, nonce)`, mapped by rejection sampling.
- Guest rolls need no extra round trip. Neither side can choose the result alone, or know it before the nonce is sent.
- A roll index is never rolled twice (ADR-0003, I11). A returning host must open the same `p_k` for the same nonce.
- If the host cannot open it, its seat is marked "roll withheld" and the next authority rolls. A second time ends the match.
- `LocalAuthority`: device CSPRNG. `ServerAuthority`: server CSPRNG. `TrustedDealer`: see section 5.

Plain host CSPRNG was rejected for online play: a biased host could never be noticed, and the fix is this cheap.

### 4. Fleet: no dealer

1. Setup: each player draws a secret seed and derives one salt per cell, `salt_i = HMAC(seed, i)`.
2. Each player publishes `H("fleet/cell/v1", matchId, seat, i, occupied_i, salt_i)` for every cell, and one salted
   commitment per ship record. Play starts when both sets are stored and signed by both sides.
3. A shot is answered with `occupied_i` and `salt_i`. The shooter checks the hash at once.
4. "Sunk" is answered by opening that ship's record. All its cells have already been hit, so nothing new leaks.
5. The player who claims the win must reveal the seed. The opponent checks ship count, shape and overlap.

| Event | Result |
|---|---|
| Wrong hit or miss answer | Opening fails at once. Match ends "opponent's answer failed verification" |
| Illegal layout, for example a missing ship | Found at the reveal. The win is not granted |
| Winner refuses or drops before the reveal | 120 s window, then "unverified, no result" |
| Loser drops before the reveal | No effect, the loser owes no proof |
| Drop during play | Pause 120 s, then "abandoned by X" |
| Layout or seed lost (cleared storage) | "Cannot verify", match ends |

The trusted host was rejected: in a two-player game it hands the guest's layout to the opponent.

### 5. Color-cards: host dealer with an audit

- The host commits to `hostSeed` first. Every guest then sends a nonce. The deck order is
  `shuffle(H("deck/v1", matchId, hostSeed, nonces))`. Only the host can compute it.
- Reshuffles derive from the same seed and an index, so the host gets no new choice.
- After the match the host reveals `hostSeed`. Clients replay every deal and show "shuffle verified" or "failed".
- This detects a stacked deck or a swapped card. It does not detect or prevent the host reading hands.
- A host may still abort and re-deal before play. Clients show the number of restarts.
- The reveal exposes all hands of the finished match. The game's design document must accept that.

| | Host dealer (chosen for MVP) | Durable Object (DO) dealer (later option) |
|---|---|---|
| Who can read hands | one player | the service operator, no player |
| Dealer loss | match ends if the same host does not return | match survives any player leaving |
| Cost direction | no Worker traffic for moves | each move adds inbound messages, DO duration and stored rows |
| Likely first limit | none | rows written, 100,000/day per account, shared with signaling |
| Extra protection needed | audit | quota guard; it widens the denial-of-service surface |

Keep a `DealerPort` interface so a DO dealer can be added without changing game rules. Decide after R-06 has measured counts.

### 6. What the user is told

Shown before "Ready", not hidden in a help page:

- color-cards TR: "Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir. Yalnızca güvendiğin
  kişilerle oyna." EN: "The host's device deals the cards. The host could look at every hand. Play with people you trust."
- fleet TR: "Filonun yeri cihazından çıkmaz. Yanlış cevaplar otomatik fark edilir." EN: "Your fleet's position stays on
  your device. False answers are detected automatically."
- race-board TR: "Zar, iki oyuncunun katkısıyla üretilir." EN: "Dice are produced from two players' input."
- Never use "cheat-proof", "secure shuffle" or "fair play guaranteed".

## Consequences

- P-02 must add `authorityMode`, seat keys, signed actions and domain-separated hashing to the protocol.
- The host's own UI also renders through `project(state, hostSeat)`. Tests must show that it never displays other hands.
- The dealer must persist its private state locally to survive a reload. It is deleted when the match ends.
- Random matchmaking and ranking need `ServerAuthority` and a new ADR.

## Alternatives rejected

- Mental-poker protocols: outside the MVP by plan, and need expert review.
- Commitment to the whole fleet layout only: a lie would surface only after the match.
- Joint open seed for cards: everybody could compute the deck.
