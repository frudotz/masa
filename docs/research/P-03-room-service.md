# P-03 · Room service

2026-12-28. Code: `workers/signaling`. MEASURED means: local workerd 1.20261217.1 through Miniflare 5.20261217.1, macOS arm64 (Apple M6), Node 24.24.0. No request went to Cloudflare. Nothing here is a Cloudflare bill.

## Parts

- **Worker**: checks Origin, body shape and address rate, then calls one object.
- **`Room`**, one per room: seats, credentials, signaling, match evidence, relay. All state is one row; proofs of finished member changes are extra rows.
- **`Budget`**, one per account: daily ledger of ADR-0007 and the hashed short codes.

No polling, heartbeat or periodic alarm. The only alarm removes an empty room (30 min) or an old one (12 h). A socket message writes a row only when it changes durable state; signaling and relay write none.

## HTTP

Bodies are JSON sent as `text/plain`, so browsers send no preflight. Any query string, and any foreign or missing Origin, gets an empty 403 before an object is called.

| Route | Body | Answer |
|---|---|---|
| `POST /v1/create` | `name, resume` | `room, seat, ticket, secret, code or null, scarce` |
| `POST /v1/join` by link | `room, secret, name, resume` | `room, seat, ticket` |
| `POST /v1/join` by code | `code, name, resume` | `room, ticket, until`: a knock |
| `POST /v1/resume` | `room, current, next` | `room, seat, ticket` |
| `GET /v1/socket` | `Sec-WebSocket-Protocol: masa.v1, <room>.<ticket>` | 101 |
| `GET /v1/health` | | `ok, version, relay` |

`resume` and `next` are the SHA-256 of a 256-bit token that the client chose. `current` is the token itself. Errors: 400 `format`, 403 `refused` (the same for every reason), 429 `rate`, 503 `quota` with `reason` (`daily`, `unknown`, or `room` / `seat` when this room or this seat used all it may ever use) and `resetAt`, 503 `unavailable`. The socket route answers with a bare status.

A repeated join and a resume share one limit per seat, 10 in 10 minutes. One knock gets three tickets.

## Socket

| From a seat | Meaning |
|---|---|
| `register {signingKey, relayKey or null}` | first message on every connection |
| `description {to, kind, sdp}`, `candidates {to, candidates}` | signaling, only to or from the hub; anything else is dropped without an answer |
| `missing {seat}`, `return` | absence |
| `remove {seat}` | asks to go on without an absent seat; ask again after a reconnect |
| `state {match or null}` | everything again, for this seat; `match` names an earlier match |
| `leave` | gives the seat up |
| `admit {knock, accept}`, `kick {seat}`, `lock {locked}`, `rotate`, `next` | owner only |
| canonical `START_CERTIFICATE`, own `CONSENT`, `BASE_CERTIFICATE` | match evidence of `@masa/protocol` |
| binary | relay frame |

| To a seat | Meaning |
|---|---|
| `room` | full public state after each change: seats, owner, hub, match id, epoch, `away` with `asked`, `removal`, `ended`; knocks for the owner |
| `description`, `candidates` | with `from` and `connection` stamped by the room |
| `invite {secret, code}`, `knock {until}` | new invite for the owner; answer to a waiting visitor |
| `error {code}` | `format, refused, rate, offline, key-locked, removed, epoch, relay-off, unavailable, quota` |
| `ROSTER`, `EPOCH_GRANT`, `BASE_CERTIFICATE` | signed evidence |
| binary | relay frame with the real sender |

Close codes: 1000 left, 1009 size, 4001 replaced (do not reconnect), 4003 removed, 4004 expired, 4008 rate or too many faults.

Limits per seat, all of which go on after a reconnect and start fresh for the next player on that seat:
- 150 messages and frames per minute, then 4008. No seat is closed because of another one's traffic.
- 20 faults in 10 minutes, then 4008. Faults are `format`, `refused` and messages after a `quota` of the `room` lane. Relay frames after the end of the relay quota are no faults: each socket is told once, and the rest is dropped.
- 20 chosen writes in 10 minutes, then the error `rate`: a new key, `missing`, `admit`, `lock`, `next`. Commands that change nothing write nothing. `return` is not limited, because others could use that to keep a seat out.
- For every seat but the owner's, 960 points of the room cap below, then `quota` with reason `seat`. A message is 1 point, an HTTP request 7, a chosen write 2 more.

`leave` and the owner's `kick` work without any budget.

## Change of members

1. The way back closes when every remaining seat has sent `remove` for the same absent seat. One hostile seat alone cannot lock out another. `match.away[].asked` shows who has asked. Requests live in the socket attachment and cost no row; a `return` clears them, and a lost socket loses its own.
   The last request stores that the way back is closed. Only after this write does the room state show `removal`, which permits consent.
2. The window cannot be lost. It is part of every `room` state, so a reconnect brings it. A seat that still owes its consent also gets the state as the answer to whatever it sends about the match, for example a repeated BASE certificate, and to `state`. No timer does this.
3. The last consent decides the GRANT, once per epoch. It is sent again on reconnect, `state` or a repeated consent.
4. The BASE certificate may come late. Until then `epoch.open` is false and the next removal is refused.
5. GRANT and BASE certificates stay until the room expires, also after `next`. A returning seat gets those of the running match by itself, and those of an earlier match with `state {match}`.

## Cost

MEASURED counts. They are the same in each run. DO requests = calls + alarms + Budget calls + socket messages / 20 (ratio SOURCED in R-01). Rows include `setAlarm`, ledger and code rows. ICE is one description and 15 candidates in one message per side.

`MEASURE=1 corepack pnpm vitest run workers/signaling/src/cost.test.ts --disable-console-intercept`

| Per room | Worker requests | DO requests | Rows |
|---|---:|---:|---:|
| Enter, 2 / 3 / 4 seats | 4 / 6 / 8 | 5.3 / 7.55 / 9.8 | 11 / 14 / 17 |
| START | 0 | 0.05 | 1 |
| One resume and one reload | 4 | 4.5 | 4 |
| One change of members, 3 / 4 seats | 0 | 0.5 / 0.8 | 7 / 8 |
| End, two alarms and deletion | 0 | 2 | 3 |
| **Total, 2 / 3 / 4 seats** | **8 / 10 / 12** | **11.85 / 14.6 / 17.15** | **19 / 29 / 33** |
| One guest by code | 2 | 3.05 | 3 |

| Per relayed match of 150 moves | Worker requests | DO requests | Rows |
|---|---:|---:|---:|
| 2 / 3 / 4 seats | 0 | 32 / 40.5 / 48 | 4 / 6 / 6 |

Not in the totals: one more row when an old code is removed later, and the rows of `deleteAll()`.

Updated R-06 table, from `node experiments/r06-cost/model.mjs`. It counts the code row and plans with the whole account quota and no safety factor:

| Room | Worker requests | DO requests | Rows | Rooms/day | First limit |
|---|---:|---:|---:|---:|---|
| 2 seats | 8 | 11.85 | 20 | 5,000 | rows |
| 3 seats | 10 | 14.6 | 30 | 3,333 | rows |
| 4 seats | 12 | 17.15 | 34 | 2,941 | rows |

The room charges of ADR-0007 (36 / 55 / 94 / 20 s) stay. A lease is now charged **2 rows instead of 1**, because the room also stores its lease count. DO requests still limit the leases, so the capacity table does not change. A four-seat room uses 33% / 31% / 36% of the three counted ones. Three times its rows would be 102, above 94. That does not break the budget: each room counts its own use and must reserve another block before it goes on.

**Active time.** MEASURED, 6 runs: 30 to 37 ms per room and 80 to 103 ms per relayed match, as wall time from sending to the last visible effect, added up, client signatures included. This is not billed time. workerd used 44 to 67 µs CPU per relay frame, read from `ps` with its 10 ms steps. An idle room with two open sockets left memory by itself within 12 s and wrote and sent nothing (n = 3). Billed active time is **BLOCKED**.

## Cost per attacker action

Costs are MEASURED by `cost.test.ts`. Shares are calculated by `model.mjs` from the limits, at the default 50% account share.

| Action | Worker requests | DO requests | Rows | What stops it |
|---|---:|---:|---:|---|
| Foreign Origin, malformed body | 1 | 0 | 0 | nothing after the Worker |
| Create | 1 | 2 | 6 | 5 per minute and address, then the budget |
| Wrong code | 1 | 1 | 0 | 30 entries per minute and address |
| Unknown room or ticket | 1 | 1 | 0 | the same 30 |
| Knock without a socket | 1 | 2 | 1 | the same 30; 3 open knocks per room for 60 s each, 3 tickets each; 20 entries per invite |
| Resume and connect | 2 | 2 | 2 | 10 per 10 minutes and seat; seat share |
| Leave, join again and connect | 2 | 2.1 | 4 | 20 entries per invite, and a leaving seat adds what it used |
| Junk message | 0 | 0.05 | 0 | closed at the 21st in 10 minutes; seat share |
| Valid message without a write | 0 | 0.05 | 0 | 150 per minute; seat share |
| Write such as `missing` or `lock` | 0 | 0.05 | 1 | 20 per 10 minutes; seat share, for the owner the room cap |
| Rotate, owner only | 0 | 1.05 | 4 | 5 per 10 minutes; room cap |

**Room cap:** 12 blocks and 40 relay leases for the whole life of a room. A generous evening (ASSUMED: 12 h, four seats, ten matches of 150 moves with two member changes each, ten reconnects per seat) needs 3 blocks and 30 leases. The rest is for phones that reconnect on every change of app; a block is taken only when it is needed.

**Seat share:** 960 points are at most 4 blocks. The same evening takes a guest about 310.

| Attacker | At most per day |
|---|---|
| One hostile guest that stays | 4 of the room's 12 blocks, 0.9% of the project's; 4.3% of its relay leases |
| One hostile guest that leaves and joins again | about 8 of the 12 blocks (calculated), then its invite is used up |
| One hostile owner, per room | 2.7% of the project's room blocks and 4.3% of its relay leases |
| One address: joins, resumes, sockets | 43% of the account's DO requests |
| One address: creates | no new rooms after 86 minutes; 14% of the account's DO requests |
| One address: requests of any kind | **100% of the account's Worker requests**, because a refused request counts too |

Remaining limits, all outages and never a bill:
- A new player starts without faults and with a new share, so an abuser that leaves and joins again does too. What is left to it: about 20 entries per invite, fewer the more it used. Only the owner can make a new invite.
- An invite can be used up on purpose, or its three knock places kept busy. Honest visitors are then refused until the owner makes a new one.
- Two or three hostile guests together can still use up a room, and one can use up its relay leases. The others can go on directly or in a new room.
- The share also meets an honest guest with a bad connection: after about 48 reconnects in one room (calculated) it is refused for good (`seat`) and needs a new room.
- The address figures ASSUME an exact rate limiter. The platform's own limiter counts per location, so many locations or addresses pass more.

## Rules broken on purpose

MEASURED. `rules.test.ts` runs each check against the product and against builds with the rule broken. Every broken build fails the check.

| Rule | Broken builds |
|---|---|
| The way back closes durably before consent | seats told before the close; decision only in memory |
| One GRANT per epoch | guards removed; removal allowed while the epoch is not open |
| The budget fails closed | silent Budget counts as yes; lost ledger counts as zero |

Broken once by hand, and caught by `match.test.ts` or `abuse.test.ts`: no block cap; no lease cap; no stored fault count; one request enough for a removal; renewal forgotten; a throwing socket not contained; a GRANT after a return; no answer to a seat that owes its consent; a GRANT without BASE dropped by `next`; no proofs on reconnect.

## Deviations

- A knock waits on its own socket, which then becomes the seat's socket. ADR-0004 planned polling, up to 20 requests more per knock.
- 95% stops new rooms. Joins into a room that is already paid for go on, and running rooms may use the last 5%.
- An unknown code is refused without calling a room, so its answer comes sooner than for a known code of a locked room. A code only gives the right to knock.
- An old resume token is refused and changes nothing. The threat model (S-11) also wanted the seat frozen, but then anybody with an old token could lock a player out.
- `compatibility_date` is 2026-12-17, the newest the pinned local runtime knows.
- The room's signing key is stored in that room's own storage, because it is needed after hibernation. It is deleted with the room.
- S-06 is checked here for evidence signatures. Moves are checked by the clients (P-02), because the server never reads them.
- Refused requests are not counted one by one. The 10% reserve stands for them (ADR-0007).

## BLOCKED: needs a real account or device

- Billed active time, and rows billed for `deleteAll()`.
- Error 1027 and Durable Object limit errors as the platform really sends them.
- The rate-limit binding, `CF-Connecting-IP` and Origin at the real edge.
- Hibernation and sockets with real browsers on mobile networks.
