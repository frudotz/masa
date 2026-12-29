# Masa runtime

## UI contract

One `Runtime` owns one active table. Import from `./runtime`. A subscription receives
the current snapshot immediately and returns an unsubscribe function. Keep the latest
snapshot in the page. Never log it, persist it separately, or show it to another player.

```ts
import { Runtime } from './runtime';

const table = new Runtime();
const stop = table.subscribe(render);
await table.startLocal('checkers', [{ name: 'A' }, { name: 'B', bot: true }]);
const move = table.getSnapshot().legal.find((a) => a.type === 'move');
if (move) await table.act(move);
stop();
table.close();
```

- Use `backgammon`, `chess`, `checkers` and `fleet` for two seats, `race-board` for two to four,
  `color-cards` for two to six, `okey`, `okey-101` or `batak` for exactly four locally (people and bots in any order)
  and for two to four people online, `pisti` for two or exactly four locally and for two to four people
  online. A room has six seats, for the largest game.
- Omit `bot` for a human. Any local combination works. Bots wait `thinkMs` (default
  350 ms) and choose from their own projection. Local games construct no Session.
  `restoreLocal()` returns whether a saved table exists. Starting another local
  table replaces the single IndexedDB checkpoint.
- For multiple humans in a hidden game, cover the table when `handoff` is true,
  ask for `names[turn]`, and call `reveal()` on confirmation. Discard previous views
  and events, including any offscreen render and accessibility text. The handoff
  guards casual viewing. Anyone controlling the shared browser can inspect local storage.
- A game component receives `view`, `seat`, `names`, `busy`, `events` and
  `act: (a) => table.act(a)`. Wait for a non-null view. A null seat has a spectator
  projection. `legal` lists normal choices including exits. For cards the listed
  announcement can be omitted. Tavla lists one order per end position and accepts every
  other legal order of the same turn. 101 lists only draw, throws, deal and exits: `lay`, `add`, `swap`
  and `take` are too many to list and are accepted when the rules accept them. Chess also accepts claims naming an intended move.
  For fleet, `{type:'place'}` chooses a layout or supply `layout` with that action.
  Use the answer and opening in `legal`. Use `matchOf(view)` before interpreting shots.
- `act` resolves to `accepted`, `busy`, `illegal-action`, `not-playing` or `storage`.
  Online, accepted means queued durably. Render only committed changes. A rival may
  win the revision and `room.match.refusals` counts rejections. Disable input while
  busy. Deduplicate animations by match and revision. A revision may carry no events
  or both a roll and the only legal pawn move.
- `seat`, `due`, `turn`, `names`, `result.winners` and `wins` use game indices.
  `turn` is the first seat due, or null. Both fleets can be due. `order[i]` gives
  the corresponding stable room seat or original local index. All fields under
  `room` and room commands use **room seat numbers**. Only a sole winner earns
  a win. The client counts each completed START once in IndexedDB for that room.
  A new device has no earlier tally. The tally is advisory and keyed by seat.

## Online rooms

Create separate instances in separate browser profiles. Supply the room service
origin without a trailing slash. The transport tries direct links before capped relay.
Call `relink()` when the choice behind the `link` option changes: an open room follows it at once.
Online bots exist only in Okey, 101, Batak and Pişti, see below.

```ts
const host = new Runtime({ service });
const invite = await host.createRoom('race-board', 'A');
const roomId = host.getSnapshot().room!.room!;
// On the guest device, after accepting the invitation
const guest = new Runtime({ service });
await guest.joinByInvite({ roomId, secret: invite.secret, playerName: 'B' });
```

1. Alternatively use `joinByCode({code, playerName})`. The owner sees `room.knocks`
   and calls `admit(id, yes)`. Other controls are `lock(yes)`, `rotateInvite()` and
   `removeSeat(number)`. Creation and joining can reject with `RoomError`.
2. When `room.matchStatus` is `lobby` and the game is present, show the trust text
   from ADR-0002 §6 for hidden games. Guests call `setReady(true)` for those terms.
   When everyone is connected and ready, the owner calls `startMatch()`.
   Null means start requested. Otherwise expect `not-owner`, `not-ready` or
   `match-running`.
3. After a result, `await rematch()` rotates the first player. `await changeGame(id)`
   selects a game. Online, wait for a fresh lobby and repeat readiness and start.
   Local rematches begin immediately. Card seat zero remains the dealer. Signed
   START settings carry `{first}`, an offset in the roster starting with the owner.
4. House rules: `startLocal(game, people, rules?)`, `createRoom(game, name, rules?)` and
   `changeRules(rules)` in the lobby take the options of `docs/rules/OPTIONS.md`. `rules` in the
   snapshot is what the table shows, or null if this page does not understand it. Then nobody can
   say ready. Show the rules before Ready. A change withdraws every Ready, and so does a new match. A rematch keeps the rules.
5. After a reload call `await resume(roomId?)`. It returns false if no seat was
   stored. Wait for the match to resume. `close()` releases the instance but keeps
   the saved seat. `await leave()` leaves the room or clears the local checkpoint.

`waiting` may contain several reasons. Inspect `room.match` for details.

| Signal                   | UI response                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `away`                   | Show `room.waitingForSeat` and the deadline. Offer `continueWithoutSeat()` only when `removal.possible` is true after the return window. Each remaining player must choose. |
| `stalled`                | Name `match.stalled.seats`. Offer `retryConnection()`, removal by the owner and leaving.                                                                                    |
| `relay`                  | Identify the active path. If `suggestNewRoom` is true, offer a new room before starting again.                                                                              |
| `quota`, `closed`        | Inspect `room.obstacle` and `room.service` for the reason and reset time. Direct play may continue. A used-up room needs replacement.                                       |
| `storage`, `lost-layout` | Retry storage via `retryConnection()`. A lost fleet cannot be recreated. Offer resignation and withholding the own layout.                                                  |
| `bot`, `handoff`         | Wait for the local bot or pass the device.                                                                                                                                  |

A null result with `room.match.ended` means the match stopped. In fleet display
`verdict.status` and `verdict.winners`, never the preliminary claims. Distinguish
`no-result` from `not-verified`. An absence can expire at the room's 120 s limit.
There is no room proof for an online player who stays connected and refuses to open.
The client cannot declare that rival's timeout. No new server timer is introduced.

## Review notes

- All games use Authority. Chess and checkers replay a signed ACTION on every
  device. Fleet also uses this single path. Each device persists its own layout and
  fresh salt before signing. It independently calls `opens` on reveals. The common
  digest covers the spectator projection. The device-specific engine hashes stay local.
- Okey, 101, Batak, Pişti and the cards share `dealer.ts`: sealed moves, one projection per seat, and a check by every
  guest. `cards.ts`, `tiles.ts`, `okey-101.ts`, `batak.ts` and `pisti.ts` say what a guest can check in each game: the public table has to
  follow from the move, own tiles from the event, and no tile may lie in two places.
- Batak uses the same START, seat order and bot policy as Okey, with the digest domain `batak-view`.
  Guests replay every move with `batak.decide`. Each other card is tested alongside each prior play
  with `legalCards`. If it would have forced following, raising, trumping or a different lead, that
  player cannot still hold it. Every subset of the other hands must have enough possible cards to
  fill its seats. This proves consistency with a possible deal. The host still knows all hands,
  could stack the deal or choose a bot move using private information. No wire change. For review
  under ADR-0002 §§1, 5b and 5c.
- House rules travel in the signed START settings as `{first, options}`, and before it in the table note
  that a guest already gets with `ready`. Games without options keep `{first}`. `readSettings` takes
  exactly the known options with known values: a missing, extra or unknown one refuses the match. A guest
  keeps the terms on the page at the moment of Ready and signs a START only with the same terms, so a
  host cannot show one rule and start another. What remains is a change that arrives just before the
  press: it is agreed to as shown, like a change of game. Every device then replays moves, points and
  winners under the signed rules. A saved match without options loads with the defaults. After a host
  reloads in a lobby the page puts its own stored table back, and a guest who was ready still is.
- Batak in pairs lays one hand open. Its owner finds exactly their own cards in it. The others check
  that it can be a hand of this deal, and take its cards out of what the closed hands may hold.
  Only the bidder may play it, and it leaves card by card.
- Pişti: two people play alone; three or four have four chairs. All plays are face up, so a guest works
  out the pile, both heaps, the pişti cards and the points again from their order. The turned centre
  card, the stock and the cards behind the heaps are the dealer's word until the hand is counted.
- 101: a guest works out the turn, rows, modes, fines, sizes and the pile of every move again, and at the
  end of a hand its own points, those of everybody unopened, the winner's credit, all fines and the
  totals. Dealer's word remain: the indicator and the order of the pile; the rack points of opened
  losers, which only have to be possible with the tiles this guest has not seen (each rack for
  itself); and whether a bot really held what it laid, unless the guest has seen that tile elsewhere.
  As every person checks their own points and all sign one table, false points are possible for bots
  and for the dealer alone. For security review.
- 101 bots decide in `bot.worker.ts` (`think.ts`), on the page only if there is no worker.
- Okey, 101, Batak and Pişti bots online: empty chairs get the highest seat numbers (0 to 7) that nobody in the room has,
  computed by every device from the certified START roster, so no setting and no message says it. The
  dealer's device enters their moves without an ACTION. A guest accepts such an entry only for a bot
  that is on turn, and never a deal or a resignation. A bot is given its own projection only, but the
  dealer's device could play it with all hands in sight: this is the trust that ADR-0002 already asks
  for. For security review.
- Between two hands of Okey, 101, Batak or Pişti every seat is due and anybody may deal; on one device the first person does.
- `continueWithoutSeat()` does nothing in Okey, 101, Batak and Pişti. A missing person ends the match without a result: at
  once if one person remains, otherwise at the room's 120 s limit.
- Only the card dealer creates the full engine. A CSPRNG drives Fisher–Yates on every
  deal and refill. The signed action carries a fresh seal. The opening travels only
  to the fixed dealer in the paired item. Each recipient gets its own projected
  event, view and digest. The actor checks the opened move against its local record.
  The dealer remains trusted for hidden cards. There is no seed disclosure.
- For dice the initial commitment is a certified entry. Subsequent commitments
  ride the entry that makes another roll due. The next nonce is never sent before
  that commitment is certified. A guest rolls with a signed nonce ACTION. For the
  host, a durable signed request goes to the next member, who checks the position
  and returns a signed nonce ACTION. Both are bound to the previous head. The
  contributor stores one nonce per START, roll and attempt across retries and tabs.
  The host cannot adapt the committed secret to the nonce. The contributor lacks
  the secret when choosing the nonce. The host learns the die after the nonce,
  stores the draft including die and opening, then releases the proposal. Every
  voter checks the commitment and rejection sampling. The result stays provisional
  until unanimous certification. Stalling and the departure exception in ADR-0002
  remain possible.
- A Tavla pair is one roll: one commitment, one nonce, one opening. `openRoll` calls the
  protocol's `openCommittedRoll` twice with the same secret and nonce, the second time under
  attempt 0. Real attempts are numbered by epoch, from 1, so the two dice never share a hash
  input. Neither side can choose one die after seeing the other. The opening roll takes one die
  per seat. Protocol and network packages are unchanged. For security review.
- A compact proposal omits repeated position fields only when needed to fit a
  broadcast. The receiver rebuilds the canonical envelope before authentication.
  Both signatures and every vote remain required. A forced move is recomputed
  through Authority on every device and included in the same signed digest.
- Only certified epoch membership can generate `remove-seat`. Each peer replays
  the GRANT sequence in order. Surviving authority and contributor retain the
  attempt. A replacement attempt needs a newly certified commitment.
- Hidden guest departures end with `room.match.ended === 'left'`. Supporting a
  continuing card game would require a START-bound exception for cards, at least
  two remaining members, and the same dealer. Worker `loseForGood` and `canRemove`
  currently close or reject it. `nextGrant` would have to forbid dealer replacement.
  The protocol epoch reducer currently gates `removal-window` on open information
  and rejects hidden GRANTs. Session also hides the choice. Any future exception
  must preserve unanimous consent, BASE recovery, owner-only openings and privacy
  of catch-up rows. The card port would then apply the certified guest removal
  and return that hand to stock. No new GRANT format is required for seat numbers.

## Evidence

MEASURED on macOS arm64, Node 24.24.0, local workerd with simulated clients.
Run `MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t workerd --reporter=verbose`.
The browser harness is `apps/web/e2e/runtime.spec.ts`. The cost model is
`node experiments/r06-cost/model.mjs`. One four-player race per version, different
random rolls. The table counts inbound binary frames, excluding 34 setup frames
per match including the first commitment.

| Version and phase | Decisions | ACTION | PROPOSAL | VOTE | VOTE_CERTIFICATE | Frames per decision |
| ----------------- | --------: | -----: | -------: | ---: | ---------------: | ------------------: |
| Before, roll      |       479 |    479 |     1544 | 1758 |              586 |                9.12 |
| Before, move      |       367 |    271 |      367 | 1101 |              367 |                5.74 |
| After, roll       |       470 |    582 |      470 | 1410 |              470 |                6.24 |
| After, move       |       137 |    100 |      137 |  411 |              137 |                5.73 |

MEASURED including setup and moves, 6,507 frames before (13.58 per roll, 22 leases)
and 3,751 after (7.98 per roll, 13 leases). The second game folded 200 mandatory
moves into rolls. ASSUMED with equal turns, no loss and the 31.9% choice rate in
the race rules, 450 rolls cost about 3,672 frames. Longer games can exceed this.
MEASURED the same way, five relayed Tavla matches of two bots' moves took 306, 321, 405, 414
and 509 frames for 38 to 65 rolls, about 8 per roll and move together, so one or two leases.
MEASURED the same way, five whole relayed Okey matches per size, medians (range): two people and
two bots 1,557 frames (1,335 to 1,659), three and one 3,667 (2,898 to 3,825), four 4,495 (3,145
to 5,317), so 6, 13 and 15 leases of a room's 40. ASSUMED people who finish less often than the
bots play longer: `experiments/r06-cost/model.mjs` gives 34 leases for four of them.
MEASURED the same way, five whole relayed 101 matches of nine hands per size, medians (range): two
people 1,387 frames (1,250 to 1,446), three 2,622 (2,497 to 2,882), four 3,837 (3,522 to 4,078), so 5,
9 and 13 leases. ASSUMED four people with 130 decisions a hand need 32 leases of 40.
MEASURED the same way, five whole relayed Pişti matches per size, medians (range): two people 1,890
frames (1,548 to 2,232), three and a bot 2,587 (2,330 to 2,844), four 3,818 (3,060 to 5,713), so 7, 9
and 13 leases, at most 20. ASSUMED a match without any pişti takes about 20 hands, or 27 leases for four.
MEASURED with the same environment and `-t 'workerd batak'`, five 11-hand matches per size.
Two people and two bots used 1,888 frames (1,887–1,893), three and one 3,503 (3,499–3,509),
four 5,093 (5,083–5,112). Median usage was 7, 12 and 17 leases, at most 18 of 40 for one match.
MEASURED the same way, one 11-hand match per size with other house rules: Eşli 1,942, 3,536 and 5,125
frames for two, three and four people, Koz Maça 5,034 for four, so again at most 18 leases. Five hands
of Koz Maça took two people 869.
The service does not publish a remaining lease count. The client conservatively
suggests a new room after a relayed match. BLOCKED for real mobile networks and
physical storage loss. These tests use loopback and simulated restarts.
