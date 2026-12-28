# P-04 · Transport and recovery

2026-12-28. Code: `packages/lobby`, `packages/network`. MEASURED means: macOS arm64 (Apple M6), Node 24.24.0, the real Worker of P-03 on local workerd through Miniflare, Playwright 1.66.1. No request left the computer: no STUN, no Cloudflare. Loopback and Playwright engines are not evidence for real networks or phones.

## Parts

- **`@masa/lobby`**: `RoomClient` (enter, resume, reconnect, register, pace, stop), `Agreement` and `voteStart` (START), `Database` and `seatStore` (IndexedDB).
- **`@masa/network`**: `Link` (one RTCPeerConnection), `Transport` (the star, direct or relay for each seat), `Match` (epoch adapter), `matchStore`, and `Session`, the facade for the UI and the game runtime.

Fixed WebRTC roles: the guest makes every offer and the hub only answers, so offers cannot cross. One negotiated, ordered channel. ICE restarts 1.5 s after `disconnected`, at once after `failed`; after 5 s the link is replaced. When the hub has a new connection to the room, the guest asks over the open link itself whether the page still has it, and dials again only without an answer in 1 s. After a lost link it first waits 1 s for news of a reloaded hub. The relay starts when direct has failed or had 10 s (ADR-0006). Direct is then tried again after 30, 60 and 120 s, and no more.

## Facade

```ts
const session = new Session({ service, game }); // game: rules of a START, see `Game` in match.ts
session.subscribe((snapshot) => {});            // also getSnapshot()
await session.createRoom({ playerName, game, rules, settings, information });
await session.joinByInvite({ roomId, secret, playerName });
await session.joinByCode({ code, playerName }); // snapshot.knockUntil until the owner answers
await session.resume();                         // after a reload; false if there is no seat
session.admit(knock, true); session.removeSeat(seat); session.lock(true); session.rotateInvite();
session.setGame(terms); session.setReady(true);
session.startMatch(); session.rematch();        // null, or why not
await session.act(payload);                     // false: not stored and not sent, also if too large
session.continueWithoutSeat();                  // only after the player chose it
session.retryConnection(); await session.leaveRoom(); session.close();
```

Rejections are `RoomError` with `code` `refused, quota, used-up, rate, format, unavailable, unreachable, storage` and `resetAt`.

Differences from `apps/web`'s `ConnectionAdapter`:

| There | Here |
|---|---|
| `roomCode` | `room` and `invite {secret, code}`. A reloaded owner has no invite until `rotateInvite()` |
| `waitingForSeatName`, `removeSeat(seatId)` | seat numbers; a seat also has `id` |
| `errorCode`, `quota` | rejected promises, `service` (state of the room connection) and `obstacle {reason, resetAt, ways}` |
| `lastResult`, `finishMatch` | `match.result` comes from the signed log. Nobody can declare a result |
| nothing | `knocks`, `knockUntil`, `match.removal {seat, from, possible, asked, chosen}`, `match.deadline`, `match.stalled {seats, since}`, `match.watching`, `match.problem` |
| `addBot`, `startLocalMatch`, manual codes, `simulateMode` | not here: P-06, P-09 and the fake adapter |

**`match.stalled`** is set when a connected seat still owes its step after the last question of rule 8 (124 s), and is null again after any progress. The match does not end by itself, nothing more is sent, and no seat is judged (ADR-0003: any seat can stall). Show who is awaited and offer: ask again (`retryConnection()`), for the owner `removeSeat(seat)`, and `leaveRoom()`. A guest sees only its hub, so it names the hub also when that waits for another guest.

`joinByCode` and `joinByInvite` first take a stored seat of that room back, so a member does not knock again. If the room cannot answer at that moment they reject, for example with `unreachable`, and the seat stays stored. `leaveRoom()` changes the snapshot at once and resolves when the room has heard it, after 2 s at most.

`mode` never is `manual` or `local`. All times in the snapshot are local clock times.

## Rules of the match adapter

1. Each step runs in one chain per tab and one Web Lock per match: read the durable state, `transitionEpoch`, write, **read again**, sign what `signingIntents` names, release the lock, send. See "Fence" for a lock that fails.
2. One transaction holds the compare-and-swap of the record, the new log rows, the move and the secret of the entry. It counts only after `complete`.
3. A seat has at most one stored move per revision, and the revision is its action id. So a repeated move has one effect.
4. After a reload everything is sent from the stored state. A seat that is behind gets the missing rows.
5. The rules of the game are checked before `gameChecked: true`.
6. A lost seat pauses the match. It can come back for the first 30 s without any alternative. Then the players may choose to go on, and the room closes the way back only when all of them have. After 120 s, or 30 s of missing agreement, the match ends without a result. All timers are one-shot.
7. A failed write stops the step before any signature. The problem `storage` stays until a write works again. A retry writes first, and only then asks others.
8. **Against standing still:** while the match is unfinished and a linked seat, or the own disk, owes this page its next step, it sends one SYNC after 4, 8, 16, 32 and 64 s and then stops. Progress or a new link starts anew. Nobody owes anything while a player thinks, so thinking costs nothing. A page that should have a match but has no START asks for it by the same rule. After the last question `match.stalled` names the seats.
9. A proposal and its detail are one item. An item longer than a packet or relay frame goes in numbered parts, up to 65,535 bytes. A detail above that ends in `game-failed` at the host, before anything is stored.
10. Times of an absence and of a change of members are stored with the state. A reload does not start a deadline again.
11. Only players of the START get anything of a match: no proposal, detail, SYNC or certificate goes to a later visitor. A player is a seat number with the signing key and session of the START roster, compared with the room's newest roster, so a visitor on a freed number is none.
12. A guest signs a START only for the terms and the authority it saw when its player pressed ready. The vote is stored first, one for each match id and roster. Changed terms need a new ready. If an unfinished start with other terms was signed already, the host registers new relay keys once, which gives a new roster.
13. A player's choice to go on belongs to one absence (`away.since`).
14. A hostile guest is bounded: one BASE per seat, 16 pieces of evidence, ten answered offers a minute, and only the authority can cause `entry-refused`. For repeated questions see rule 15.
15. **A guest that asks too much slows only itself.** Log rows and what follows them are sent when nothing else waits. There is one answer at a time for each seat, from the row it names. Questions without progress are answered after 2, 4, 8, 16 and then every 32 s, which is sooner than an honest seat asks; 64 calm seconds start anew. Over the relay all answers together take at most 40 of the 120 messages a minute, the seats in turn. Three refused moves are answered at once, more of them at the same growing distances. The START certificate follows the same distances. At most 131,070 bytes wait for one seat; with more the queue is dropped and the seat gets the state once.
16. A move is checked for size inside a PROPOSAL before it is stored. If it does not fit, `act()` returns false; the host refuses such a move of a guest.
17. A stored seat is replaced only after the room has confirmed another one.

### Fence

A tab that gets the lock and did not hold it last raises a stored number. Each signature is preceded by a read that compares this number and the version. The same read happens again after the last signature of a step, before anything is sent. If it fails, everything of that step is thrown away and the step starts again.

What remains: if the Web Lock itself fails, another tab can take over between the last read and the sending. On a direct link that is only the release of the lock; on the relay the encryption of the frame comes on top. Both take milliseconds (ASSUMED, not measured). A vote can then leave although the other tab has just stored a consent. A signature can also be *made* in the time between the read and WebCrypto's answer, but it does not leave the page. WebCrypto cannot run inside an IndexedDB transaction, so this cannot be closed completely. Seat records are written under their own lock on what is stored at that moment.

The room cuts off a seat with too many refused messages. The client therefore sends nothing after `quota` until `resetAt` (text and relay apart; `leave` and `kick` are free), at most 120 messages a minute, reports an absence at most three times while the room shows that seat online (each time four times later), and repeats a `remove` only after a new connection.

A guest has about 48 reconnects in one room. The backoff therefore starts again only after 5 steady minutes. While the browser is offline, or the page is hidden and all its links of a running match are direct, no try is made. Each `online` or `visibilitychange` then allows one.

## Acceptance

| Criterion | Evidence, all MEASURED |
|---|---|
| Pause and return first, change of members last | `match-loss.test.ts`, `session.test.ts` (real Worker), browser tests with 3 seats, direct and relay |
| Repeated action has one effect | `match.test.ts`: the page of the authority, the mover or another guest ends at every await between load, save, sign and send, and comes back |
| Vote of an old epoch is refused | `match-loss.test.ts` |
| Second loss waits and ends only at the limit | `match-loss.test.ts` with a fake clock |
| Relay if direct fails; reason and ways if it is off or out of quota | `transport.test.ts`, browser test with only relay candidates allowed and no TURN |
| A direct match ends properly without the room service | browser test: workerd is stopped after the first move, 3 seats, Chromium and Firefox; `transport.test.ts` for quota errors |

Browser scenarios, one run each on the final code:

| Scenario | Chromium | Firefox | WebKit |
|---|---|---|---|
| Direct, 2 and 4 seats, to the result | pass | pass | BLOCKED |
| Room service stopped during a direct match | pass | pass | BLOCKED |
| Hidden page during a direct match makes no request | pass | pass | BLOCKED |
| Two signaling messages per side and setup | pass | pass | BLOCKED |
| Relay, 2 seats, to the result | pass | pass | pass |
| Direct impossible, relay takes over | pass | pass | pass |
| Host reloads during moves, 3 times | direct, relay | direct, relay | relay |
| Three seats lose a guest and finish | direct, relay | direct, relay | relay |

Playwright's WebKit makes no direct link here: it was tried once without the skip and went to the relay, as in R-02. For Firefox the test page must be served from 127.0.0.1, because Firefox offers only the address it reached the page from.

**Rules broken on purpose** (`rules.test.ts`). The checks hold in the product and fail in each broken build:

| Broken build | Noticed |
|---|---|
| Resolves on request success and trusts its own memory | yes |
| Signs before it stores | yes |
| Two tabs without lock and compare-and-swap | yes |

Resolving on success *alone* is harmless in this design, because rule 1 reads again and a read waits for the open write. So the first build breaks both.

## Cost

MEASURED, `MEASURE=1 corepack pnpm vitest run packages/network/src/cost.test.ts --disable-console-intercept`, two rounds each, the same in every round:

| Relayed move | 2 seats | 3 seats | 4 seats | R-06 model |
|---|---:|---:|---:|---:|
| of a guest | 4 | 5 | 6 | `n + 2` |
| of the host | 3 | 4 | 5 | `n + 2` |

- A move writes no text message, so it costs no signaling. A direct move costs the room nothing. `experiments/r06-cost/model.mjs` stays valid and slightly pessimistic.
- The largest frame was 3,771 of 4,096 bytes (four seats, toy game with one number per move). A broadcast to three guests has 1,333 bytes per seat. An entry with larger facts goes out as three frames instead of one, which makes a move cost `n + 4` (calculated). A detail above about 4,000 bytes adds one frame per guest and further 4,000 bytes.
- **Rule 8** adds nothing to a move without a loss: the table above did not change. After one lost frame a move cost 1, 2 and 2 more messages (lost proposal; 2, 3 and 4 seats) and 3, 6 and 8 more (lost vote), MEASURED once each in the same test. One round is `4(n - 1) + 1` at most and there are five, so a seat that never answers costs at most 65 frames for one move at four seats (calculated). `model.mjs` has no row for lost frames and none is needed for its normal case.
- **One dice roll** (ADR-0002, not built yet, so all of this is calculated). The commitment travels with the entry before, the nonce with the roller's ACTION, the opened secret with the PROPOSAL. A guest's roll then costs `n + 2`, like a move. When the host rolls, it has to ask the next seat for a nonce: `n + 3`. On average that is 4.5 messages with two seats and 6.25 with four. With four seats a signed nonce and the secret do not fit (ASSUMED) into the 1,333 bytes of a broadcast (the toy game nearly fills them already), so a roll takes two frames more: 8.25.
- **Kızma Birader fits into the 40 leases of a room, but only about twice.** With the numbers of `docs/rules/race-board.md`:

| Match, all over the relay | Rolls | Entries | Messages | Leases of 300 |
|---|---:|---:|---:|---:|
| 2 seats, median | 152 | 281 | 1,100 | 4 |
| 4 seats, median | 450 | 800 | 4,800 to 5,700 | 17 to 20 |
| 4 seats, longest of 10,000 | 906 | 1,583 (ASSUMED, same share of moves) | 9,600 to 11,400 | 32 to 38 |

  A third four-seat match in the same room would stop with `used-up`. The host sends about six messages for a roll with a move, so with 120 a minute the table can do at most 20 of these a minute.
- A second start with other terms, after one that did not finish, costs one `register`.
- **Setup of one direct link: two messages from each side**, one description and one `candidates`. Candidates wait for the end of gathering, at most 500 ms. MEASURED in Chromium and Firefox for a first setup, a guest reload and a host reload (`table.spec.ts`, three repeats), and with ten trickled candidates in the fake network (`transport.test.ts`). A STUN answer that takes longer than 500 ms costs one more; how often is BLOCKED until G1.
- A new socket of the hub or of a guest costs no signaling while the direct link stands. An ICE restart costs one setup again.
- P-03 counted one setup per guest. START costs one message.

Size, minified and gzipped with esbuild: lobby 5.3 KiB, network 17.9 KiB, together with protocol and engine 28.1 KiB. The first route today has 49.6 of 180 KiB and does not load them yet.

## Deviations

- The room reports an absent seat after 3 s without a link (hub) or 8 s (guest, if the room still shows the hub online), so that a short break costs no row.
- A closed page is noticed at different speed. In Chromium on loopback the direct three-seat test took 14.8 s against 3.7 s in Firefox (one run), mostly waiting for ICE to notice.
- The same link opened twice in one browser takes the same seat, and the older tab stops. This makes a repeated `join` safe.
- After error `rate` the client waits two minutes, after `unavailable` 8 s, and then sends once more what the room still lacks.
- `retryConnection` does nothing before the `resetAt` of a used up quota.

## Needs from others

- **Protocol:** START has no offer message. The client uses an unsigned note between hub and guest; the votes under it are signed and checked. Proof that the authority signed two entries reaches only the guest that saw them, because guests have no link to each other.
- **P-05/UI:** the differences above, `match.stalled` among them. `setReady(true)` does nothing before the table is there (`gameId`), and `ready` falls back to false when the owner changes the game. A removal needs a clear question to every remaining player (`asked`), and `used-up` needs "open a new room". An invite can be used up too: visitors then get `refused` until the owner calls `rotateInvite()`.
- **P-06:** a `Game` port (`decide, detail, check, apply`). `packages/network/test/toy.ts` is a template on the real engine. Hidden games need another detail for each viewer, so they cannot use one broadcast.
- **Hosting:** the site needs `connect-src` for the room service, and `ALLOWED_ORIGINS` if it has another origin.
- **P-09:** `packages/network/src/manual` is untouched.

## BLOCKED: needs the owner's phones or an account (G1)

- Direct links over real networks, NAT and mobile data, with the public STUN server. Share of tables that need the relay.
- Safari and iOS: direct links, background tabs, storage eviction.
- Real power loss between two writes. The tests abort transactions and end pages; `durability: strict` is only a wish to the browser.
- Error 1027 as the platform sends it. The client ASSUMES a bare 429 means the daily limit until midnight UTC.

## Slow machines

The first CI runs on a small machine failed in places that were never seen here. One was a gap in the product: no snapshot followed when the 30 s of a lost seat ended, so a page would not have offered the choice. `removal.possible` now changes by itself. The others were tests that took a fixed wait for the end of all work.

After the fixes of the independent review, load runs failed in four more places, all of them tests: a wait for a state that lasted a moment, a bound for lost frames that was guessed and is now derived, a loss of a seat before the room had the START (it takes no report then), and one test that was too long for the slow cores and is now two.

After the second review two more tests failed under load, again not the product: one moved the clock before a timer was set, and one looked for three letters in encrypted bytes, which random bytes sometimes contain.

MEASURED after the first review: both packages 40 of 40 runs clean with 10 at once plus 6 busy loops, 5 of 5 on the slow cores only (`taskpolicy -b`). Session tests alone: 58 of 58. The two-tab check alone: 22 of 22 on the slow cores. Browser: 121 Chromium tests with `THROTTLE=12` (each page 1 to 12 times slower, 77 of them next to 8 busy loops), and 22 in Chromium and Firefox on the slow cores.

MEASURED on the final code of the second review: 18 of 18 runs of both packages with 6 at once plus 4 busy loops, 42 of 42 of the session tests with 5 at once, and 22 of 22 Chromium tests with `THROTTLE=12`.

## Running the browser tests on macOS

Firefox needs a disposable `HOME` and `CFFIXED_USER_HOME` (R-03 addendum). WebKit must keep the normal one: with a disposable home, storing a non-extractable key in IndexedDB blocks the page (MEASURED once each way; the login keychain as the cause is ASSUMED). The specs in `packages/network/browser` set this for Firefox themselves. For the other specs run the projects apart.
