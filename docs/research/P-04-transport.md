# P-04 · Transport and recovery

2026-12-28. Code: `packages/lobby`, `packages/network`. MEASURED means: macOS arm64 (Apple M6), Node 24.24.0, the real Worker of P-03 on local workerd through Miniflare, Playwright 1.66.1. No request left the computer: no STUN, no Cloudflare. Loopback and Playwright engines are not evidence for real networks or phones.

## Parts

- **`@masa/lobby`**: `RoomClient` (enter, resume, reconnect, register, pace, stop), `Agreement` and `voteStart` (START), `Database` and `seatStore` (IndexedDB).
- **`@masa/network`**: `Link` (one RTCPeerConnection), `Transport` (the star, direct or relay for each seat), `Match` (epoch adapter), `matchStore`, and `Session`, the facade for the UI and the game runtime.

Fixed WebRTC roles: the guest makes every offer and the hub only answers, so offers cannot cross. One negotiated, ordered channel. ICE restarts 1.5 s after `disconnected`, at once after `failed`; after 5 s the link is replaced. The relay starts when direct has failed or had 10 s (ADR-0006). Direct is then tried again after 30, 60 and 120 s, and no more.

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
await session.act(payload);                     // false: not stored and not sent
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
| nothing | `knocks`, `knockUntil`, `match.removal {seat, from, asked, chosen}`, `match.deadline`, `match.watching`, `match.problem` |
| `addBot`, `startLocalMatch`, manual codes, `simulateMode` | not here: P-06, P-09 and the fake adapter |

`mode` never is `manual` or `local`. All times in the snapshot are local clock times.

## Rules of the match adapter

1. Each step runs in one chain per tab and one Web Lock per match: read the durable state, `transitionEpoch`, write, **read again**, sign what `signingIntents` names, release the lock, send.
2. One transaction holds the compare-and-swap of the record, the new log rows, the move and the secret of the entry. It counts only after `complete`.
3. A seat has at most one stored move per revision, and the revision is its action id. So a repeated move has one effect.
4. After a reload everything is sent from the stored state. A seat that is behind gets the missing rows.
5. The rules of the game are checked before `gameChecked: true`.
6. A lost seat pauses the match. It can come back for the first 30 s without any alternative. Then the players may choose to go on, and the room closes the way back only when all of them have. After 120 s, or 30 s of missing agreement, the match ends without a result. All timers are one-shot.
7. A failed write stops the step before any signature. The seat asks for the current state again after 1 s, three times at most.

The room cuts off a seat with too many refused messages. The client therefore sends nothing after `quota` until `resetAt` (text and relay apart), reports an absence once per room view, and repeats a `remove` only after a new connection.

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
- The largest frame was 3,753 of 4,096 bytes (four seats, toy game with one number per move). A broadcast to three guests has 1,333 bytes per seat. An entry with larger facts goes out as three frames instead of one, which makes a move cost `n + 4`.
- Setup of one direct guest: two messages from each side (description, candidates batched for 100 ms) in the fake network. P-03 counted one. START costs one message.
- An ICE restart costs the same again.

Size, minified and gzipped with esbuild: lobby 4.5 KiB, network 13.4 KiB, together with protocol and engine 22.8 KiB. The first route today has 49.6 of 180 KiB and does not load them yet.

## Deviations

- The room reports an absent seat after 3 s without a link (hub) or 8 s (guest, if the room still shows the hub online), so that a short break costs no row.
- A closed page is noticed at different speed. In Chromium on loopback the direct three-seat test took 14.7 s against 3.8 s in Firefox (one run), mostly waiting for ICE to notice.
- The same link opened twice in one browser takes the same seat, and the older tab stops. This makes a repeated `join` safe.
- `retryConnection` does nothing before the `resetAt` of a used up quota.

## Needs from others

- **Protocol:** START has no offer message. The client uses an unsigned note between hub and guest; the votes under it are signed and checked. Proof that the authority signed two entries reaches only the guest that saw them, because guests have no link to each other.
- **P-05/UI:** the differences above. A removal needs a clear question to every remaining player (`asked`), and `used-up` needs "open a new room".
- **P-06:** a `Game` port (`decide, detail, check, apply`). `packages/network/test/toy.ts` is a template on the real engine. Hidden games need another detail for each viewer, so they cannot use one broadcast.
- **Hosting:** the site needs `connect-src` for the room service, and `ALLOWED_ORIGINS` if it has another origin.
- **P-09:** `packages/network/src/manual` is untouched.

## BLOCKED: needs the owner's phones or an account (G1)

- Direct links over real networks, NAT and mobile data, with the public STUN server. Share of tables that need the relay.
- Safari and iOS: direct links, background tabs, storage eviction.
- Real power loss between two writes. The tests abort transactions and end pages; `durability: strict` is only a wish to the browser.
- Error 1027 as the platform sends it. The client ASSUMES a bare 429 means the daily limit until midnight UTC.
