# Kemer — Original Colour/Number Card Game (v1)

**Status:** PROPOSED, waiting for owner approval.  
**Module:** `games/color-cards`  
**Date:** 2026-12-28  
**Authority model:** `TrustedDealer` (ADR-0002); per-viewer state and event projection (ADR-0005).

---

## 1. Concept exploration and choice

Three structurally distinct colour/number card games were sketched for 2–6 players, 5–10 minutes per round, 1-minute learnability, and a 390 px phone screen.

### Concept A — Kemer (Two-Pile Harmony Shedding) — **CHOSEN**
Two open face-up piles (Left and Right) sit beside a draw deck; the deck uses 5 symbol-paired colours (numbers 1–7, two copies each) plus 5 colourless Keystone cards (75 total). On your turn, play one card onto either pile matching its colour or number, or draw one card if stuck. Whenever a numbered play turns two unmatched piles into a match, it triggers a **Harmony**: matching both piles' **colour** seals the other pile for one turn and forces the current leader(s) to draw 1 card; matching both piles' **number** lets you hand 1 card of your choice from your hand to any opponent (provided you keep at least 1 card). First to 0 cards wins. Fits on 390 px with three central slots, teaches in 60 seconds, creates a real dilemma on bridge cards, and scales cleanly from 2 to 6 players.

### Concept B — Tırmanış (Stepwise Colour Climbing)
A climbing-shedding game using 5 symbol-paired colours (1–9, 45 cards) plus 5 Pivot cards. The lead player opens with a single card, an equal-number pair, or a 2-card same-colour run; subsequent players must beat the current play within the same category or pass and take 1 card from a 2-card face-up market. When every other player passes, the table clears, the winner leads next, and hands 1 card from their hand to the first passer. Rejected because 2-player climbing snowballs severely when one player holds high cards, three beat hierarchies take longer than one minute to explain, and initial high-card draw luck dominates short rounds.

### Concept C — Pazar (Open-Row Market Cascade)
A drafting and penalty-avoidance game with 5 symbol-paired colours (1–10, 50 cards) and a shared 4-card face-up Market row. Each player builds personal ascending colour columns in front of them; on a turn you either claim a Market card into your column for run points or insert a card from your hand into one end of the Market, pushing the opposite card into the penalty pile of whichever player leads that colour. Round ends when the draw deck empties; runs minus penalties score. Rejected because showing up to six players' multi-colour tableaus on a 390 px phone requires constant tab-switching, and dual scoring slows first-time comprehension.

### Why Concept A (Kemer) was chosen
- **Choice density from turn 1:** Two open piles give players multiple legal targets (~80% of turns offer ≥2 distinct legal plays) and turn any card matching one pile's colour and the other pile's number into an explicit Colour Harmony vs. Number Harmony dilemma.
- **Built-in catch-up without runaway loops:** Colour Harmony targets the fewest-card opponent(s), and Number Harmony lets players dump a card onto any chosen leader, flattening seat-order advantage across 2–6 seats without adding extra action-card types.
- **Phone ergonomics:** Three central card slots (Left pile, Draw deck, Right pile) fit side by side at 390 px with ≥44×44 px touch targets and compact hands (average peak 6.5–11.0 cards).
- **Single-action turns:** Every turn is one atomic action with one network round-trip; no simultaneous moves, no reaction-speed button, and no two-step "draw then maybe play" sub-phase.

### Originality and mechanics disclosure
Kemer uses long-known, public-domain card-game building blocks: **shedding** (emptying your hand first), **colour/number matching**, **hand management**, and **targeted card passing**. It is **not** UNO, Skip-Bo, Phase 10, Rummikub, Exploding Kittens, or Taki:
- **Not used:** 4-colour 0–9 108-card deck; Skip, Reverse, Draw Two, or Wild Draw Four action cards; any "call out at one card left" rule; diagonal-oval card graphics; simultaneous play or reaction-speed rules.
- **Distinctive core:** Two active piles whose cross-pile transitions (unmatched → matched in colour or number) are the sole trigger for player interaction, plus the strict mutual exclusivity between Colour Harmony and Number Harmony.

---

## 2. Deck list and card types (75 cards)

Every card has a permanent, unique `cardId`, a penalty value (for end-of-round scoring), and—for coloured cards—a permanently paired geometric symbol that does not overlap with standard playing-card suits.

### 2.1 Colours and permanent symbols

| Code | Name | Symbol | Suggested high-contrast hex (light/dark UI) |
|---|---|---|---|
| `V` | Vermilion | Triangle (`▲`) | `#D55E00` |
| `C` | Cobalt | Square (`■`) | `#0072B2` |
| `E` | Emerald | Circle (`●`) | `#009E73` |
| `A` | Amber | Star (`★`) | `#D99B00` |
| `P` | Plum | Crescent (`☾`) | `#9E3B82` |

### 2.2 Card types

1. **Numbered cards (70 cards):** 5 colours × numbers `1` through `7` × 2 copies (`a` and `b`).
   - `kind: "num"`, `colour ∈ {V, C, E, A, P}`, `number ∈ {1..7}`, `points = number`.
2. **Keystone cards (5 cards):** Colourless neutral cards marked with a hollow diamond (`◇`).
   - `kind: "keystone"`, `colour: null`, `number: null`, `points = 10`.

### 2.3 Complete deck manifest (75 unique IDs)

| Group | Unique `cardId` list | Count | Points each |
|---|---|---:|---:|
| Vermilion (`▲`) | `V-1-a`, `V-1-b`, `V-2-a`, `V-2-b`, `V-3-a`, `V-3-b`, `V-4-a`, `V-4-b`, `V-5-a`, `V-5-b`, `V-6-a`, `V-6-b`, `V-7-a`, `V-7-b` | 14 | 1–7 |
| Cobalt (`■`) | `C-1-a`, `C-1-b`, `C-2-a`, `C-2-b`, `C-3-a`, `C-3-b`, `C-4-a`, `C-4-b`, `C-5-a`, `C-5-b`, `C-6-a`, `C-6-b`, `C-7-a`, `C-7-b` | 14 | 1–7 |
| Emerald (`●`) | `E-1-a`, `E-1-b`, `E-2-a`, `E-2-b`, `E-3-a`, `E-3-b`, `E-4-a`, `E-4-b`, `E-5-a`, `E-5-b`, `E-6-a`, `E-6-b`, `E-7-a`, `E-7-b` | 14 | 1–7 |
| Amber (`★`) | `A-1-a`, `A-1-b`, `A-2-a`, `A-2-b`, `A-3-a`, `A-3-b`, `A-4-a`, `A-4-b`, `A-5-a`, `A-5-b`, `A-6-a`, `A-6-b`, `A-7-a`, `A-7-b` | 14 | 1–7 |
| Plum (`☾`) | `P-1-a`, `P-1-b`, `P-2-a`, `P-2-b`, `P-3-a`, `P-3-b`, `P-4-a`, `P-4-b`, `P-5-a`, `P-5-b`, `P-6-a`, `P-6-b`, `P-7-a`, `P-7-b` | 14 | 1–7 |
| Keystone (`◇`) | `K-1`, `K-2`, `K-3`, `K-4`, `K-5` | 5 | 10 |
| **Total** | **75 unique cards** | **75** | **Sum = 330** |

**Inventory conservation invariant:** At every committed revision, the disjoint union of all active players' hands, `drawPile`, `buried`, `piles.left.top`, and `piles.right.top` equals the exact 75-card set above. No card is ever duplicated or destroyed.

---

## 3. Setup per player count (2–6 players)

Seats are indexed `0 .. N-1` in room config order; Seat `0` takes the first turn.

| Players (`N`) | Starting hand formula | Cards per seat | Total dealt | Remaining deck after table setup |
|---:|---|---|---:|---:|
| 2 | `12 − N` (+1 to Seat 0) | Seat 0: **11**, Seat 1: **10** | 21 | 52 |
| 3 | `12 − N` | **9** each | 27 | 46 |
| 4 | `12 − N` | **8** each | 32 | 41 |
| 5 | `12 − N` | **7** each | 35 | 38 |
| 6 | `12 − N` | **6** each | 36 | 37 |

**Deal procedure (performed by the authority using CSPRNG):**
1. Shuffle all 75 cards into `drawPile`.
2. Deal `12 − N` rounds of one card to each seat `0 .. N-1`. If `N = 2`, deal 1 extra card to Seat `0` (offsets first-move advantage; see Section 10).
3. Reveal cards from the top of `drawPile` until a **numbered** card appears; place it face-up on `left`. Any skipped Keystones are set aside.
4. Continue revealing from `drawPile` until a **numbered** card appears whose **colour ≠ left.colour AND number ≠ left.number**; place it face-up on `right`.
5. Return all set-aside cards to `drawPile` and shuffle `drawPile` again.
6. Set `buried = []`, `left.sealed = false`, `right.sealed = false`, `reshuffleCount = 0`, `turnsPlayed = 0`, `currentSeat = 0`.

**Setup feasibility proof:** At most 36 cards are dealt to hands, leaving ≥ 39 cards in `drawPile`, of which at most 5 are Keystones (≥ 34 numbered cards remain). Once `left = (c, n)` is chosen, at most `14 + 8 = 22` numbered cards in the entire deck share `c` or `n` (including `left` itself). Therefore at least `34 − 22 = 12` valid `right` cards are guaranteed to remain for every deal.

---

## 4. Turn structure, actions and combinations

Play proceeds clockwise in ascending `activeSeats` order. Each turn is **one atomic action** validated solely from the current state and action payload.

### 4.1 Action schemas

1. **`play`** (active player only):
   `{ type: "play", cardId: string, pile: "left" | "right", chosenColour?: Colour, giftCardId?: string, giftTargetSeat?: number }`
2. **`draw`** (active player only):
   `{ type: "draw" }` — legal **only** when the active player has **zero** legal `play` actions.
3. **`resign`** (any active player, on or off turn):
   `{ type: "resign" }`

### 4.2 Matching rules

Each pile `p ∈ {left, right}` stores `{ top: Card, colour: Colour, number: 1..7 | null, sealed: boolean }`.

- **Numbered card `(col, num)`** is legal on pile `p` iff:
  1. `p.sealed === false`, AND
  2. `col === p.colour` **OR** (`p.number !== null` AND `num === p.number`).
  - `chosenColour` must be omitted/null.
- **Keystone (`K-1`..`K-5`)** is legal on **either** pile `p`, **even if `p.sealed === true`** (playing a Keystone breaks the Seal).
  - `chosenColour ∈ {V, C, E, A, P}` **must** be supplied.
  - `giftCardId` and `giftTargetSeat` must be omitted/null.
  - After playing, `p` becomes `{ top: card, colour: chosenColour, number: null, sealed: false }`.
  - A Keystone **never** triggers Harmony.

### 4.3 Harmony detection and mutual-exclusivity proof

When a **numbered** card `(col, num)` is played onto pile `p`, compare the two piles immediately **before** (`beforeL`, `beforeR`) and **after** (`afterL`, `afterR`) placing the card:

- `wasColourMatch = (beforeL.colour === beforeR.colour)`
- `isColourMatch  = (afterL.colour === afterR.colour)`
- `wasNumberMatch = (beforeL.number !== null && beforeL.number === beforeR.number)`
- `isNumberMatch  = (afterL.number !== null && afterL.number === afterR.number)`

- **Colour Harmony** triggers iff `!wasColourMatch && isColourMatch`.
- **Number Harmony** triggers iff `!wasNumberMatch && isNumberMatch`.

**Mutual-exclusivity theorem:** Colour Harmony and Number Harmony can **never** trigger on the same play.  
*Proof:* Suppose both `!wasColourMatch` (`c1 ≠ c2`) and `!wasNumberMatch` (`n1 ≠ n2`, or at least one is `null`) hold before play on `left`. To satisfy `isColourMatch` (`col = c2`), the card cannot match `left`'s colour `c1`, so legality on `left` requires `n1 ≠ null` and `num = n1`; then `afterL.number = n1 ≠ n2`, so `isNumberMatch` is false. Conversely, to satisfy `isNumberMatch` (`num = n2 ≠ null`), the card cannot match `left`'s number `n1`, so legality requires `col = c1`; then `afterL.colour = c1 ≠ c2`, so `isColourMatch` is false. By symmetry the same holds on `right`. ∎

### 4.4 Harmony effects

1. **Colour Harmony → Tide & Seal** (no extra player input required):
   - **Seal:** The **other** pile (`pile === "left" ? "right" : "left"`) is set to `sealed = true` until the end of the next active player's turn.
   - **Tide:** Find `minCards = min(hands[s].length)` across all active opponents `s ≠ actor`. Every active opponent with `hands[s].length === minCards` draws 1 card from `drawPile`, resolved **clockwise starting immediately after `actor`**.
2. **Number Harmony → Gift**:
   - **If `hands[actor].length >= 3` before playing** (so the actor still has ≥ 2 cards left after playing):
     - `giftCardId` (a card in `hands[actor]` with `giftCardId !== cardId`) and `giftTargetSeat` (an active seat ≠ `actor`) **must** be included in the `play` action.
     - That card moves directly from `hands[actor]` into `hands[giftTargetSeat]`. (Neither third-party players nor spectators see which card was gifted.)
   - **If `hands[actor].length <= 2` before playing:**
     - No Gift occurs (`giftCardId` and `giftTargetSeat` must be omitted). If the actor had 2 cards, they keep their 1 remaining card—preventing an unanswerable 2→0 jump and giving the table one turn to react without any reaction-speed callout rule. If the actor had 1 card, they win immediately.

### 4.5 Exact resolution order

**On `play`:**
1. Compute `harmony` (`"colour" | "number" | null`) from state prior to mutation.
2. Push `piles[pile].top` onto `buried`; remove `cardId` from `hands[actor]`; set `piles[pile]` to the played card (with `chosenColour` and `number = null` for Keystones).
3. Clear any existing Seal on both piles (`left.sealed = false`, `right.sealed = false`).
4. Increment `turnsPlayed += 1`.
5. **Empty-hand check:** If `hands[actor].length === 0`, the round ends immediately (`endReason = "empty-hand"`, `winners = [actor]`). No Harmony effect runs.
6. **Harmony resolution:**
   - If `harmony === "colour"`: set `piles[otherPile].sealed = true`; resolve Tide draws in clockwise order after `actor` (triggering reshuffle if needed; if a draw cannot be fulfilled, end immediately with `endReason = "deck-exhausted"`).
   - If `harmony === "number"` and `hands[actor].length >= 2`: move `giftCardId` from `hands[actor]` to `hands[giftTargetSeat]`.
7. **Turn-limit check:** If `turnsPlayed >= 180`, end immediately (`endReason = "turn-limit"`).
8. Advance `currentSeat` to the next active seat clockwise.

**On `draw`:**
1. Clear any existing Seal on both piles.
2. Draw 1 card from `drawPile` (reshuffling `buried` if `drawPile` is empty and allowed). If no card can be drawn, end immediately (`endReason = "deck-exhausted"`).
3. Append drawn card to `hands[actor]` and increment `turnsPlayed += 1`.
4. If `turnsPlayed >= 180`, end immediately (`endReason = "turn-limit"`).
5. Advance `currentSeat` to the next active seat clockwise.

---

## 5. Deck exhaustion, reshuffling and termination proof

### 5.1 Reshuffling rule
Whenever any draw (from `draw` or Colour Harmony Tide) finds `drawPile.length === 0`:
- If `reshuffleCount < 3` **and** `buried.length > 0`: shuffle all cards in `buried` with the authority CSPRNG to form the new `drawPile`, set `buried = []`, increment `reshuffleCount += 1`, and draw the top card.
- If `reshuffleCount >= 3` **or** `buried.length === 0`: the draw fails and the round **ends immediately** (`endReason = "deck-exhausted"`). No further Tide draws occur.

### 5.2 Guaranteed termination
Every round is strictly finite by **two** independent bounds:
1. **Hard turn bound (`MAX_TURNS = 180`):** Every `play` and `draw` increments `turnsPlayed` by 1, and every `resign`/removal strictly decreases `activeSeats.length` (ending at 1 active seat). Thus a round executes at most 180 turns and at most `N − 1 ≤ 5` resignations before ending.
2. **Deck conservation bound (`MAX_RESHUFFLES = 3`):** Even without the turn cap, `drawPile` can supply at most `D_0 + 3 × 73 ≤ 52 + 219 = 271` cards total across initial deck and three reshuffles. Each `draw` consumes 1 card from `drawPile`; each non-Tide `play` strictly reduces total cards held across all hands by 1 (normal play `-1`; Gift `-2 + 1 = -1`; Keystone `-1`); each Tide `play` removes 1 card from the actor's hand while consuming `k ≥ 1` cards from `drawPile`. Hence total draws ≤ 271 and total plays ≤ `H_0 + 271 ≤ 307`.

In 75,000 simulated rounds (Section 10), **0 rounds (0.00%)** hit either bound.

---

## 6. Scoring, endings and ties

### 6.1 Endings

| `endReason` | Trigger | `result.winners` |
|---|---|---|
| `empty-hand` | Active player reaches 0 cards | `[actor]` |
| `deck-exhausted` | A required draw cannot be fulfilled (`reshuffleCount >= 3` or `buried.length === 0`) | Lowest hand penalty among `activeSeats` |
| `turn-limit` | `turnsPlayed === 180` with no empty hand | Lowest hand penalty among `activeSeats` |
| `forfeit` | Resignations/removals leave exactly 1 active seat | `[soleActiveSeat]` |
| `dealer-lost` / `abandoned` | Dealer fails to return in 120 s, or 2P disconnect timeout / no agreement (ADR-0003) | `[]` (no result) |

### 6.2 Penalty scoring and tie-breakers
Each active player's hand penalty is the sum of remaining card values (`1–7` for numbered cards, `10` for each Keystone).
- On `empty-hand`, the winner scores `0` penalty and opponents' penalty totals are reported on the results screen (useful for optional multi-round sessions where the group tracks cumulative lowest penalty).
- On `deck-exhausted` or `turn-limit`:
  1. Lowest total hand penalty wins.
  2. Tie-breaker 1: **fewest cards in hand**.
  3. Tie-breaker 2: **shared draw**—all remaining tied seats are returned in ascending seat order in `result.winners` (per ADR-0005; never broken by seat order).

---

## 7. Public vs. private state and trust boundary (ADR-0002 & ADR-0005)

### 7.1 Trust notice before "Ready" (mandatory, ADR-0002 §6)
> "Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir."  
> *(English UI: "The room host's device deals the cards. The host could technically inspect all hands.")*

No verifiable shuffle or post-match seed reveal is claimed or implemented (revealing the seed would expose every hand retroactively).

### 7.2 Full authority state vs. per-viewer projection

| Field | Authority (`State`) | Projected `View` for seat `s` | Projected `View` for `spectator` |
|---|---|---|---|
| `playerCount`, `activeSeats`, `currentSeat` | Full | Public | Public |
| `piles.left`, `piles.right` (`top`, `colour`, `number`, `sealed`) | Full | Public | Public |
| `handCounts` (array of integers) | Derived | Public | Public |
| `hands[s]` | All seats | **Only `myHand` (seat `s`)** | `null` |
| `hands[other]` | All seats | **Omitted** | **Omitted** |
| `drawPile` | Ordered `Card[]` | Only `drawCount: number` | Only `drawCount: number` |
| `buried` | Ordered `Card[]` | Only `buriedCount: number` | Only `buriedCount: number` |
| `reshuffleCount`, `turnsPlayed` | Full | Public | Public |
| `result` (`winners`, `endReason`, `penalties`) | Full | Public (`penalties` only, not unplayed cards) | Public (`penalties` only) |

### 7.3 Per-viewer event projection (ADR-0005)
- `CARD_DRAWN`: Only `actor` receives `drawnCard: Card`; every other viewer receives `drawnCard: null`.
- `CARD_PLAYED`:
  - `card`, `pile`, `chosenColour`, `harmony`, `sealedPile`, `tideTargets`, `giftTargetSeat`, counts, and `result` are public.
  - `myTideCard`: populated **only** for viewers `v ∈ tideTargets` (each sees only their own drawn card); `null` for everyone else.
  - `giftCard`: populated **only** for `actor` and `giftTargetSeat`; `null` for all other seats and spectators.
- `PLAYER_LEFT`: Public metadata (`seat`, `reason`, `cardsBuriedCount`, `activeSeats`, `buriedCount`, `sealCleared`, `nextSeat`, `result`). The leaver's cards are **never** revealed.
- **End-screen secrecy (ADR-0002):** By default, `result` publishes only numeric `penalties` and final `handCounts`—never unplayed hand contents, `drawPile`, or `buried`—so non-interference (`gameSecrecy`) holds through end and rematch screens. (Whether to add an optional tabletop hand-reveal at round end is an open owner decision.)
- **Hashes:** Clients receive only hashes of their own projected `View` and salted digests per ADR-0002/0005; the authority never broadcasts a hash of full `State`.

---

## 8. Reconnect and player leaving mid-round

Aligned with ADR-0003 (invariant J6: a hidden-information match never changes dealer):

1. **Host (dealer) disconnects:** Match pauses immediately for up to **120 s**. If the same host returns within 120 s, play resumes from the committed revision. Otherwise the round ends cleanly with `endReason = "dealer-lost"`, `winners = []`. No host migration occurs.
2. **Guest disconnects in a 2-player match (or when only 2 active seats remain):** Match pauses for up to **120 s** with no early continue option. If the guest does not return, the round ends with `endReason = "abandoned"`, `winners = []`.
3. **Guest disconnects in a 3–6 player match (host still present):**
   - Match pauses for **30 s** (return-only window).
   - After 30 s, remaining seats may unanimously choose "continue without X" (within a 30 s agreement window; overall hard pause cap 120 s). Because the dealer stays unchanged, J6 holds.
   - Once removed (or upon explicit `resign`), X's hand is moved **face-down into `buried`** (conserving all 75 cards without leaking X's cards), X is removed from `activeSeats`, and if it was X's turn any active Seal clears and turn advances clockwise. X may spectate with spectator projection (`myHand: null`).
   - If active seats drop to 1 via `resign`, the last active seat wins (`forfeit`).

---

## 9. Bot design

A bot implements the standard `Bot` interface over **`View` only**—it never receives opponent hands, `drawPile`, or `buried` (preventing hidden-state leakage by construction). Heavy search is unnecessary; the single-ply heuristic runs in < 0.2 ms in a Web Worker (or direct pure call within frame budget):

1. If only `draw` is legal, return `{ type: "draw" }`.
2. If holding 1 card and it is playable, play it immediately to win.
3. Score each legal `(card, pile)` play:
   - Base: `+1.1 × card.points` (shed higher penalty risk first).
   - **Number Harmony (`Gift`, when `hand.length >= 3`):** `+22`, plus `+16` if the leader opponent has 1 card; target the opponent with the fewest cards (tie-break: next clockwise); gift the highest-scoring non-Keystone card that does not match the post-play piles (preferring singleton colours).
   - **Colour Harmony (`Tide & Seal`):** `+15 + 8 × tiedLeaderCount`, plus `+15` if the leader has ≤ 2 cards, plus `+8` if the next seat has ≤ 2 cards.
   - **Keystone:** `-12` penalty when `hand.length >= 3` (preserve escape hatches), `0` at `hand.length === 2`; pick the colour with the highest sum of `points + 2` in remaining hand.
   - **Hand flexibility & setup:** `+1.5` for each remaining card matching a post-play pile, plus `+2.5` for each remaining bridge card that sets up a Harmony on the next turn.
4. Pick the highest-scoring legal action.

---

## 10. Simulation results and tuning log

Standalone zero-dependency reference engine and seeded simulator live in `experiments/g05-cards/`.

### 10.1 Iterative rule changes made from simulation evidence

1. **V1 (`75` cards, `7` starting cards, `CH = Gift`, `NH = Swap`):**
   - *Finding:* 2P rounds were too short (mean 15.6 turns, ~2.5 min) with a 9.6-point Seat-0 bias (`54.8% / 45.2%`), and Number Harmony triggered on only 1.1–1.8% of turns because Gift (`-2` you / `+1` opp) dominated Swap (`-1` you / `0` opp) on every bridge card.
2. **V2 (`85` cards, scaled hands `10/9/8/7/7`, testing `Swap/Seal` vs `Gift/Pulse`):**
   - *Finding:* Removing leader-targeting (`Swap + Seal`) caused catastrophic 6P seat bias (`33.4%` for Seat 0 vs `4.8%` for Seat 5). Introducing a catch-up Harmony (`Pulse`) flattened 4–6P seat win rates to within ~2% of `1/N`. Adding 1 extra starting card to Seat 0 in 2P eliminated the 2P first-player edge (`54.4%` → `49.3–50.8%`).
3. **V3–V4 (Balancing both Harmonies, preventing 2→0 Gift jump, simplifying Seal UX):**
   - *Change:* Paired **Colour Harmony → Tide (tied leaders draw 1) + Auto-Seal Other Pile** (zero extra taps on mobile!) with **Number Harmony → Gift (only when ≥ 2 cards remain after playing)**.
   - *Change:* Returned to the tighter **75-card deck (`5 × 1–7 × 2 + 5K`)** with the clean **`12 − N`** starting hand formula (`11/10` in 2P, `9` in 3P, `8` in 4P, `7` in 5P, `6` in 6P). This kept 6P rounds brisk (~52 turns instead of ~64), kept peak hands compact for 390 px screens, raised choice density to 78–83%, and lifted sensible-vs-random win rates across all player counts.

### 10.2 Final measured metrics (**MEASURED**)

- **Command:** `node experiments/g05-cards/sim.mjs 5000 20261228`
- **Environment:** Node `v24.24.0`, macOS (ARM64), standalone plain JavaScript, seeded Mulberry32 PRNG (`seedBase = 20261228`).
- **Sample size:** **5,000 rounds per player count × 3 matchups × 5 player counts = 75,000 rounds** (card inventory invariant asserted on every turn of the first 200 rounds per suite and at the end of all 75,000 rounds: 0 violations).

| Players | Turns mean (med / p95 / max), all-sensible | Turns mean, all-random | ≥2 legal plays (≥2 distinct cards), all-sensible | Colour / Number Harmony rate | 1 Sensible vs (N−1) Random win rate (baseline) | Seat win rates, all-sensible | Peak hand avg / max | Hit bound (`180` turns or `3` reshuffles) |
|---:|---|---|---|---:|---|---|---:|---:|
| **2P** | 24.2 (23 / 37 / 71) | 27.2 | 80.3% (74.6%) | 9.5% / 8.2% | **75.6%** (50.0%) | 51.8% / 48.2% | 11.0 / 13 | 0 / 5,000 (0.00%) |
| **3P** | 33.0 (32 / 43 / 81) | 31.0 | 83.3% (77.4%) | 12.6% / 5.4% | **55.7%** (33.3%) | 34.0% / 33.0% / 33.0% | 9.4 / 12 | 0 / 5,000 (0.00%) |
| **4P** | 41.6 (41 / 54 / 85) | 34.5 | 83.2% (77.0%) | 13.0% / 4.8% | **42.5%** (25.0%) | 25.7% / 24.8% / 24.2% / 25.3% | 8.4 / 11 | 0 / 5,000 (0.00%) |
| **5P** | 48.4 (47 / 65 / 98) | 36.8 | 81.4% (74.7%) | 12.9% / 4.1% | **33.9%** (20.0%) | 19.7% / 20.0% / 19.9% / 19.7% / 20.8% | 7.4 / 10 | 0 / 5,000 (0.00%) |
| **6P** | 52.2 (51 / 73 / 119) | 36.8 | 78.0% (70.6%) | 12.3% / 3.4% | **26.1%** (16.7%) | 17.0% / 16.9% / 17.4% / 15.7% / 16.0% / 16.9% | 6.5 / 9 | 0 / 5,000 (0.00%) |

- **Estimated round duration (ASSUMED at ~9–11 s per turn in friend rooms):** ~4–5 min (2P), ~5–6 min (3P), ~6–8 min (4P), ~7–9 min (5P), ~8–10 min (6P).
- **All-random bound check:** `0 / 25,000` (0.00%); **1-sensible-vs-random bound check:** `0 / 25,000` (0.00%).

### 10.3 Known weak points (honest assessment)
- **2P duration is at the brisk edge (~4–5 min):** Median 23 turns in 2P is fast if both players tap quickly; a multi-round match option (e.g., first to 2 wins) or playing a quick rematch covers longer 2P sessions.
- **5–6P skill compression:** Automatic leader-targeting on Colour Harmony (Tide) flattens seat bias to ±1% and keeps everyone in contention, but also means random players accidentally slow down a skilled leader (`26.1%` vs `16.7%` baseline in 6P, compared to `75.6%` vs `50.0%` in 2P).
- **All-random seat bias in 3–6P:** When nobody plays purposefully (all-random), Seat 0 still wins slightly more (`20.4%` vs `14.5%` in 6P) because random bots trigger fewer Harmonies; with sensible play this bias disappears completely (`17.0%` vs `16.9%`).
- **TrustedDealer ceiling (ADR-0002):** A modified host client can inspect all hands; acceptable for private friend rooms with the mandatory Ready notice, unsuitable for anonymous competitive matchmaking without a future `ServerAuthority`.

---

## 11. Test vectors (14 hand-derived cases)

All 14 vectors below are hand-derived from Sections 2–7 and independently checked (**MEASURED**, `node experiments/g05-cards/verify-vectors.mjs`, Node `v24.24.0`, 14/14 PASS). Unlisted cards sit in `drawPile` (or `buried` when testing reshuffle/exhaustion) to maintain the 75-card inventory.

| ID | Setup summary | Action (`actor`) | Expected outcome |
|---|---|---|---|
| **TV-01** | 3P; `L = V-4-a`, `R = C-5-a`; Seat 0 hand `[V-6-a, E-2-a]` | Seat 0: `play V-6-a` on `left` | Legal. No Harmony. `L = V-6-a`, `V-4-a` moved to `buried`, Seat 0 hand `[E-2-a]`, `currentSeat = 1`, `turnsPlayed = 1`. |
| **TV-02** | 4P; `L = V-4-a`, `R = C-6-a`; hands sizes `[3, 2, 3, 2]`; Seat 0 holds `C-4-a`; `drawPile` top `[V-1-a, A-7-a]` | Seat 0: `play C-4-a` on `left` | **Colour Harmony (Tide & Seal).** `L = C-4-a`, `R.sealed = true`. Tied leaders are Seat 1 and Seat 3 (2 cards each): clockwise order gives `V-1-a` to Seat 1 and `A-7-a` to Seat 3 (both now 3 cards). `currentSeat = 1`. |
| **TV-03** | 3P; `L = V-4-a`, `R = C-6-a`; Seat 0 hand `[V-6-a, P-7-a, E-2-a]`, Seat 1 `[C-1-a]` | Seat 0: `play V-6-a` on `left`, `giftCardId = P-7-a`, `giftTargetSeat = 1` | **Number Harmony (Gift).** Seat 0 had 3 cards (≥ 2 left after play), so `P-7-a` moves to Seat 1 (`[C-1-a, P-7-a]`), Seat 0 left with `[E-2-a]`, no pile sealed, `currentSeat = 1`. |
| **TV-04** | 3P; `L = V-4-a`, `R = C-6-a`; Seat 0 hand `[V-6-a, P-7-a]` (only 2 cards) | (a) `play V-6-a` on `left` with gift fields; (b) `play V-6-a` on `left` without gift fields | (a) Rejected (`UNEXPECTED_GIFT_FIELDS`). (b) Legal: `harmony = "number"`, `giftTransfer = null`, Seat 0 keeps `[P-7-a]` (no 2→0 jump), `result = null`, `currentSeat = 1`. |
| **TV-05** | 2P; `L = C-4-a`, `R = C-6-a` (already same colour); Seat 0 holds `[C-2-a, P-5-a]` | Seat 0: `play C-2-a` on `left` | Legal. **No Harmony** (`wasColourMatch` was already true). No Seal, no Tide draw, Seat 1 stays at 2 cards. |
| **TV-06** | 2P; `L = V-4-a`, `R = C-6-a (sealed)`; Seat 0 holds `[C-2-a, K-1, E-3-a]` | (a) `play C-2-a` on `right`; (b) `play K-1` on `right`, `chosenColour = V` | (a) Rejected (`CARD_DOES_NOT_MATCH_PILE` because `right` is sealed). (b) Legal: `R = {top: K-1, colour: V, number: null, sealed: false}`. Seal broken; **no Colour Harmony** even though both piles are now `V`. |
| **TV-07** | 3P; `L = V-6-b`, `R = K-1 (colour: V, number: null)`; Seat 0 hand `[V-6-a, E-7-a, A-1-a]` | Seat 0: `play V-6-a` on `right`, `giftCardId = E-7-a`, `giftTargetSeat = 1` | Legal (`V` matches `R.colour`). Before: colour already matched (`V`), number unmatched (`6 ≠ null`). After: both `6` → **Number Harmony (Gift)** moves `E-7-a` to Seat 1. |
| **TV-08** | 2P; (a) `L = V-4-a`, `R = C-6-a`, Seat 0 holds `V-1-a`; (b) `L = V-4-a`, `R = E-6-a (sealed)`, Seat 0 holds `[E-2-a, P-3-a]`, `drawTop = [C-7-a]` | Seat 0: `draw` | (a) Rejected (`LEGAL_PLAY_EXISTS`). (b) Legal (`E-2-a` blocked by sealed `right`). Seat 0 draws `C-7-a`, `right.sealed` clears to `false`, `currentSeat = 1`. |
| **TV-09** | 3P; `L = V-4-a`, `R = C-6-a`; Seat 0 holds `[C-4-a]` (last card); Seat 1 `[E-5-a, K-2]` (15 pts), Seat 2 `[A-2-a, P-3-a]` (5 pts) | Seat 0: `play C-4-a` on `left` | Legal. Immediate win (`endReason = "empty-hand"`, `winners = [0]`, `penalties = {0: 0, 1: 15, 2: 5}`). Colour Harmony Tide & Seal are **skipped**. |
| **TV-10** | 2P; `L = V-4-a`, `R = C-6-a`; Seat 0 holds `[P-2-a]` (stuck); `drawPile = []`, `buried.length = 71`, `reshuffleCount = 2` | Seat 0: `draw` | Legal. `buried` shuffles into `drawPile`, `reshuffleCount` becomes `3`, Seat 0 draws 1 card (`drawPile.length = 70`, `buried.length = 0`), round continues. |
| **TV-11** | 3P; `drawPile = []`, `reshuffleCount = 3`; Seat 0 stuck and draws. (a) Hands: `[P-6-a]` (6 pts, 1 card), `[A-2-a, A-4-a]` (6 pts, 2 cards), `[K-1]` (10 pts); (b) Hands: `[P-2-a, P-5-a]` (7 pts, 2 cards), `[A-3-a, A-4-a]` (7 pts, 2 cards), `[E-7-a, K-2]` (17 pts) | Seat 0: `draw` | `endReason = "deck-exhausted"`. (a) Tie on 6 pts broken by fewest cards → `winners = [0]`. (b) Equal penalty (7) and equal card count (2) → shared draw `winners = [0, 1]`. |
| **TV-12** | 2P; `turnsPlayed = 179`; `L = V-2-a`, `R = C-6-a`; Seat 0 `[V-7-a, E-3-a]`, Seat 1 `[A-4-a, P-1-a]` | Seat 0: `play V-7-a` on `left` | `turnsPlayed` hits `180` → `endReason = "turn-limit"`. Seat 0 penalty = 3 (`E-3-a`), Seat 1 penalty = 5 (`A-4-a + P-1-a`) → `winners = [0]`. |
| **TV-13** | 3P; `L = A-1-a`, `R = P-2-a (sealed)`, `currentSeat = 1` (3 cards in hand) | (a) Seat 1: `resign`; (b) then Seat 2: `resign` | (a) Seat 1's 3 cards move face-down to `buried`, `activeSeats = [0, 2]`, `right.sealed` clears, `currentSeat = 2`, round continues. (b) Sole active Seat 0 wins (`endReason = "forfeit"`, `winners = [0]`). |
| **TV-14** | Twin-trace secrecy: two 3P states identical in public fields and Seat 2's hand `[E-3-a, E-4-a]`, differing only in Seat 0's gifted card (`P-7-a` vs `A-5-a`) and Seat 1's hand | Seat 0 plays `V-6-a` on `left` gifting to Seat 1 | `projectState(sA, 2)` deep-equals `projectState(sB, 2)`; `projectEvent(eA, 2)` deep-equals `projectEvent(eB, 2)` with `giftCard = null`; spectator views are likewise identical with `myHand = null`; Seat 1's event reveals only the gifted card they received. |

---

## 12. Phone wireframe (390 × 844 px portrait)

Target viewport: **390 px CSS width**, safe-area insets respected, zero horizontal scroll, minimum **44×44 px** tap targets.

```text
+------------------------------------------+  <- 390 px
| [Room #4K9]  Turn 14   [?] [Chat] [Menu] |  44 px top bar
+------------------------------------------+
| [Ayşe 4] [Can 2*] [Efe 5] [Mert 6]       |  56 px opponent chips
|   (* = fewest cards / Tide target)       |  (wraps cleanly for 5 opps)
+------------------------------------------+
|  Status: Your turn — pick a card         |  28 px live-region banner
|                                          |
|  +----------+  +--------+  +----------+  |
|  | ▲ 4      |  |  DECK  |  | ■ 6  🔒  |  |  140 px central table
|  |  LEFT    |  |   38   |  |  RIGHT   |  |  Left: 108x140
|  | Vermilion|  | [Draw] |  |  SEALED  |  |  Deck:  88x124
|  +----------+  +--------+  +----------+  |  Right: 108x140 (padlock + dim)
|                                          |
|  (When card selected, legal pile glows;  |
|   if Harmony triggers, badge previews:   |
|   "Colour Harmony: Tide & Seal" OR       |
|   "Number Harmony: Gift 1 card")         |
+------------------------------------------+
|  Inline Drawer (only on Keystone / Gift):|  0 px normally;
|  [Pick colour: ▲ ■ ● ★ ☾]   or           |  84 px when active
|  [Gift card: tap hand -> tap opponent]   |
+------------------------------------------+
|  Your Hand (8 cards — 2 rows of 4–5):    |  ~220 px hand area
|  +------+ +------+ +------+ +------+     |  Each card: 74x98 px
|  | ▲ 6  | | ■ 4  | | ● 2  | | ★ 7  |     |  (large corner symbol +
|  |  ▲   | |  ■   | |  ●   | |  ★   |     |   bold numeral, ≥44px)
|  +------+ +------+ +------+ +------+     |
|  +------+ +------+ +------+ +------+     |  Playable cards slightly
|  | ☾ 1  | | ◇ K  | | ▲ 3  | | ● 5  |     |  raised; unplayable muted
|  |  ☾   | |  ◇   | |  ▲   | |  ●   |     |  (still inspectable).
|  +------+ +------+ +------+ +------+     |
+------------------------------------------+
```

**Interaction flow (tap-to-select, no drag required):**
1. Tap a card in your hand (lifts 8 px with focus ring; legal target pile(s) highlight with clear outline + "Play Left" / "Play Right" label and a Harmony preview tag if applicable).
2. Tap the highlighted pile (or tap the same card again to cancel).
3. If plain play or Colour Harmony: action submits immediately (**2 taps total**).
4. If Keystone: inline 5-button colour+symbol strip appears (each ≥ 52×52 px) → tap colour to submit (**3 taps**).
5. If Number Harmony (and ≥ 2 cards remain): inline banner prompts "Tap a card to Gift, then tap an opponent" (opponent auto-selected in 2P) → tap Confirm (**3–4 taps**, with Cancel button at every step to prevent mis-taps).
6. If no card is playable: `[Draw]` button on the Deck pulses gently and becomes active (**1 tap**).

---

## 13. Accessibility (WCAG 2.2 AA)

- **Colour-independent encoding:** Every colour is permanently paired with a distinct geometric symbol (`▲`, `■`, `●`, `★`, `☾`) and a text/ARIA label (e.g., `"Vermilion Triangle 6"`, `"Keystone Diamond"`). Palette hues are chosen for deuteranopia, protanopia, tritanopia, and monochrome legibility, with ≥ 4.5:1 text/icon contrast against card faces.
- **No timing or reaction rules:** Zero real-time slaps, zero "call out at 1 card" race conditions, zero simultaneous actions; network latency never penalises a player.
- **Keyboard operation:** Full Tab/Arrow navigation across hand cards, piles, draw deck, and inline colour/opponent pickers, with visible `:focus-visible` rings and `Escape` to cancel a staged play.
- **Screen-reader support:** `aria-live="polite"` status region announces every committed turn in plain language (e.g., *"Can played Cobalt Square 4 on Left — Colour Harmony! Right pile is sealed; Ayşe drew 1 card. Your turn."*), without ever exposing private cards of other players.
- **Reduced motion & touch safety:** Honours `prefers-reduced-motion: reduce` (instant state transitions instead of slide/flip animations); all interactive targets ≥ 44×44 CSS px with tap-then-confirm preventing accidental plays on small screens.

---

## 14. Open decisions for the product owner

1. **Default session length:** Ship v1 as single-round games (5–10 min, instant rematch button) — **Recommended** — or add multi-round cumulative penalty scoring (e.g., play to 50 points) in v1?
2. **2-player Seat-0 balancing card:** Keep Seat 0 starting with 11 cards vs. Seat 1's 10 cards in 2-player games (reduces Seat-0 advantage from ~55% to 51.8%) — **Recommended** — or deal 10 each for symmetrical simplicity?
3. **End-of-round hand visibility & 3+ player guest drop:** Keep remaining hands private at round end (showing penalty totals only, preserving strict end-screen secrecy per ADR-0002) and allow 3–6 player games to continue without a dropped guest via unanimous consent (burying their hand face-down) — **Recommended** — or reveal remaining hands at showdown / abort immediately whenever any player leaves?
