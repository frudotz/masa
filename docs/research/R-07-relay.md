# R-07 · WebSocket relay and budget guard

**ASSUMED verdict · 2026-12-28.** Keep the capped fallback behind the ADR-0007 Free-account gate and kill switch. The design can stop on exhaustion. The counters cannot guarantee service availability or prevent charges under a different account configuration. The proposed 333 fully relayed four-seat matches/day is too high even under R-06's pricing assumptions.

**MEASURED · local only.** From `experiments/r07-relay`, run `npm ci --offline --no-audit --no-fund && npm test && npm run bench` with the npm cache and Playwright Chromium installed. macOS 27.2.1 arm64, Node 24.24.0, npm 11.21.3, Miniflare 5.20261217.1, workerd 1.20261217.1, Chromium 158.0.8127.18. Both strict type checks and 12/12 tests passed. No remote calls to Cloudflare.

## Unanimous moves

**MEASURED · [moves.json](../../experiments/r07-relay/results/moves.json).** Six rooms, 150 guest moves each, 4,053 inbound frames. Application bytes include routing and encryption, exclude WebSocket framing, setup and transport headers. Wall p95 runs from local send through delivery to all recipients, excluding client crypto. Burst runs raised fixed one-second limits from 100/socket and 200/room to 10,000 and 20,000 respectively.

| Seats | Certificate | In / out per match | In / out bytes | Budget writes | p95 µs |
|---|---|---:|---:|---:|---:|
| 2 | immediate | 600 / 600 | 98,272 / 98,272 | 1 | 202 |
| 2 | batched | 451 / 451 | 73,836 / 73,836 | 1 | 154 |
| 3 | immediate | 750 / 1,050 | 218,016 / 219,816 | 2 | 194 |
| 3 | batched | 601 / 752 | 150,966 / 151,872 | 2 | 187 |
| 4 | immediate | 900 / 1,500 | 376,032 / 379,632 | 2 | 307 |
| 4 | batched | 751 / 1,053 | 247,296 / 249,108 | 2 | 1,170 |

**MEASURED.** Immediate in/out per move was 4/4, 5/7 and 6/10. A 64-byte request led to a host proposal with its signed vote and previous certificate, one vote from each guest, then a full certificate. The fixture signed chained entries with ECDSA P-256, committed each vote to local client-side SQLite before sending, and verified every signature. Batching carried the previous proof on the next proposal and sent the terminal proof separately. It saved 149 inbound frames per match and zero leases. No room SQL reads or writes during these moves. Each successful Budget call used two cursor reads and one write.

**ASSUMED.** Use immediate proofs unless the next proposal is ready. Delaying proof can stall a player waiting for commitment before acting. Each guest still needs to see the proposal before voting. No cross-seat vote aggregation. For `m` guest moves, plan `m(n+2)` inbound and `m(3n−2)` outbound. Subtract one of each per host turn. Batching saves at most `m−1` inbound broadcasts and `(m−1)(n−1)` deliveries. The signed fixture uses protocol replies as receipts. Add one inbound frame per standalone ACK and each retry if using the generic transport adapter. The two-seat baseline has no slack in its first lease.

## Runtime and failure tests

- **MEASURED · [burst.json](../../experiments/r07-relay/results/burst.json).** Twelve pipelined blocks of 101 encrypted 38-byte frames. All 1,212 arrived once in order across 11 forced hibernations and two renewals. Two attachments recovered and two room rows read per wake, zero wake writes. Three ledger writes, 588 credits left. A successful renewal holds subsequent events during one Budget call.
- **MEASURED · [idle.json](../../experiments/r07-relay/results/idle.json).** One room, two sockets, zero server application messages during 15.001 s real idle and a simulated two-hour clock jump. Both attachments restored after natural idle and again after forced eviction. No DO timers, alarms or polling. **BLOCKED** for a full two-hour wall run by the one-minute benchmark constraint.
- **MEASURED · [handler.json](../../experiments/r07-relay/results/handler.json).** Local workerd handler clock p95 was 0 ms in all six trials, too coarse. External delivery peaked at 10.277 ms. Same synchronous handler in Node with simulated sockets and attachments, 6,000 three-way broadcasts, wall p50/p95/max 13/24/570 µs, process CPU 105,627 µs total (17.6 µs/frame). Local workerd process CPU via `ps` grew 100 ms over 1,212 burst messages (~83 µs/message including proxy, eviction and inspection). These proxies fall below the 51 ms active and 10 ms CPU targets on average. Neither measures billed duration or limits per invocation.
- **MEASURED · [races.json](../../experiments/r07-relay/results/races.json).** At 5% share, 31/100 concurrent creation reservations and 42/100 concurrent renewals passed, all four counters within their pools after eviction. Tests covered missing state, service failure, refusal after 600 deliveries, UTC reset, stale credit, stamps, epoch, one-use admission, kill switch, 4,096-byte cap and both rate windows.
- **MEASURED · npm test.** Chromium lab with mDNS hiding disabled, one delayed local negotiation, one encrypted relay action with its ACK dropped, 150 unique actions after replay and direct completion. A separate two-seat direct transport fixture verified the 150th unanimous certificate while simulated server responses alternated 1027 and 429 after move one. Relay errors pause with a reason and retain pending actions.

## ADR corrections and R-06 inputs

**MEASURED · ADR-0006.** The same hibernating socket handles signaling and binary relay. One four-seat canary test covered unicast and broadcast. The clear value was absent from observed DO ingress, egress, SQLite state, attachments and captured local logs, and recovered at the intended endpoints. One hundred concurrent seals used distinct counters. Wrong room, epoch, direction, seats, broadcast flag and modified ciphertext failed authentication.

**ASSUMED · ADR-0006.** Specify a fresh ECDH P-256 key per connection generation separate from signing keys. HKDF-SHA256 binds room, epoch and ordered seats. AES-256-GCM authenticates that context and broadcast mode. Never reset counters under a reused key. Choose pairwise records for simple removal and private hands. With `g` guests and `P` bytes each, send `6 + g(P+30)` bytes once (2 length, 12 nonce, 16 tag per record). A shared key costs `6 + P + 30` for identical content, requires rekeying on membership changes and lets each holder authenticate group traffic. At three guests and 256 bytes, 864 versus 292 bytes. Cap the entire frame, leaving 1,333 bytes per equal broadcast payload or 4,060 unicast.

**ASSUMED · ADR-0007 and [model.json](../../experiments/r07-relay/results/model.json).** Retain R-06 limits and 20:1 as planning inputs. Apply 60/30/10 separately to each resource, including writes. Fence the reserve for recovery. R-06 already includes resume and cleanup in the room block. The following blocks list Worker requests, DO requests, active ms and rows written in that order.

- Room `[36, 55, 94100, 94]` from R-06 four-seat x3, rounding up and adding one Budget call, 100 ms allowance and one ledger write.
- Lease `[0, 31, 30100, 1]` per 600 inbound frames including one Budget call, 50 ms/frame and 100 ms allowance. Charge `ceil(frames/600)` **per room per UTC day**. Never refund tails. Add two reads per successful reservation, one per denial and two per room wake. Count denied requests, malformed input and extra signaling separately.
- Use the highest consumed fraction within each pool before admission. At 70% warn and stop first leases, at 85% stop renewals or code rooms in their respective pools, at 95% stop link rooms. The last block may cross a warning but cannot exceed a hard cap. At 50% share hard ceilings are 319 rooms and 483 leases. Thresholds allow 304 link rooms or 272 code rooms, up to 412 leases including renewals. Four-seat 150-move matches need two leases each, giving 170 sequential or at most 206 with favorable ordering. A 30-day projection assumes identical daily demand.

**BLOCKED.** Without an authorized account, actual metering of hibernation gaps, cold starts, attachment updates, rejected traffic, request rounding, per-event CPU, shared-account depletion and provider failure responses remains unknown. No real-device or NAT evidence. **ASSUMED risks.** The fixed roster fixture omits resume, migration and persistent browser replay across reloads. It trusts signaling for identity. The lab initializes the ledger explicitly. Missing or invalid state denies service. Keep test routes out of deployments. Invalid traffic can exhaust shared quota before admission, and a mid-match refusal can still require manual recovery.
