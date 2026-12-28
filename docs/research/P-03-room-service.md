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

`resume` and `next` are the SHA-256 of a 256-bit token that the client chose. `current` is the token itself. Errors: 400 `format`, 403 `refused` (the same for every reason), 429 `rate`, 503 `quota` with `reason` (`daily` or `unknown`) and `resetAt`, 503 `unavailable`. The socket route answers with a bare status.

## Socket

| From a seat | Meaning |
|---|---|
| `register {signingKey, relayKey or null}` | first message on every connection |
| `description {to, kind, sdp}`, `candidates {to, candidates}` | signaling, only to or from the hub |
| `missing {seat}`, `return`, `remove {seat}` | absence and member change |
| `state {match or null}` | everything again, for this seat; `match` names an earlier match |
| `leave` | gives the seat up |
| `admit {knock, accept}`, `kick {seat}`, `lock {locked}`, `rotate`, `next` | owner only |
| canonical `START_CERTIFICATE`, own `CONSENT`, `BASE_CERTIFICATE` | match evidence of `@masa/protocol` |
| binary | relay frame |

| To a seat | Meaning |
|---|---|
| `room` | full public state after each change: seats, owner, hub, match id, epoch, `away`, `removal`, `ended`; knocks for the owner |
| `description`, `candidates` | with `from` and `connection` stamped by the room |
| `invite {secret, code}`, `knock {until}` | new invite for the owner; answer to a waiting visitor |
| `error {code}` | `format, refused, offline, key-locked, removed, epoch, relay-off, unavailable, quota` |
| `ROSTER`, `EPOCH_GRANT`, `BASE_CERTIFICATE` | signed evidence |
| binary | relay frame with the real sender |

Close codes: 1000 left, 1009 size, 4001 replaced (do not reconnect), 4003 removed, 4004 expired, 4008 rate.

## Change of members

1. `remove` stores that the way back is closed. Only after this write does the room state show `removal`, which permits consent.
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
| One change of members, 3 / 4 seats | 0 | 0.45 / 0.7 | 7 / 8 |
| End, two alarms and deletion | 0 | 2 | 3 |
| **Total, 2 / 3 / 4 seats** | **8 / 10 / 12** | **11.85 / 14.55 / 17.05** | **19 / 29 / 33** |
| One guest by code | 2 | 3.05 | 3 |

| Per relayed match of 150 moves | Worker requests | DO requests | Rows |
|---|---:|---:|---:|
| 2 / 3 / 4 seats | 0 | 32 / 40.5 / 48 | 2 / 3 / 3 |

Not in the totals: one more row when an old code is removed later, and the rows of `deleteAll()`.

Updated R-06 table, from `node experiments/r06-cost/model.mjs`. It counts the code row and plans with the whole account quota and no safety factor:

| Room | Worker requests | DO requests | Rows | Rooms/day | First limit |
|---|---:|---:|---:|---:|---|
| 2 seats | 8 | 11.85 | 20 | 5,000 | rows |
| 3 seats | 10 | 14.55 | 30 | 3,333 | rows |
| 4 seats | 12 | 17.05 | 34 | 2,941 | rows |

The charges of ADR-0007 (36 / 55 / 94 / 20 s) stay. A four-seat room uses 33% / 31% / 36% of the three counted ones. Three times its rows would be 102, above 94. That does not break the budget: each room counts its own use and must reserve another block before it goes on.

**Active time.** MEASURED, 4 runs: 30 to 35 ms per room and 80 to 103 ms per relayed match, as wall time from sending to the last visible effect, added up, client signatures included. This is not billed time. workerd used 50 to 67 µs CPU per relay frame, read from `ps` with its 10 ms steps. An idle room with two open sockets left memory by itself within 12 s and wrote and sent nothing (n = 2). Billed active time is **BLOCKED**.

## Rules broken on purpose

MEASURED. `rules.test.ts` runs each check against the product and against builds with the rule broken. Every broken build fails the check.

| Rule | Broken builds |
|---|---|
| The way back closes durably before consent | seats told before the close; decision only in memory |
| One GRANT per epoch | guards removed; removal allowed while the epoch is not open |
| The budget fails closed | silent Budget counts as yes; lost ledger counts as zero |

Broken once by hand, and caught by `match.test.ts`: no answer to a seat that owes its consent; a GRANT without BASE dropped by `next`; no proofs on reconnect.

## Deviations

- A knock waits on its own socket, which then becomes the seat's socket. ADR-0004 planned polling, up to 20 requests more per knock.
- 95% stops new rooms. Joins into a room that is already paid for go on, and running rooms may use the last 5%.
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
