# S-01d · Credentials, impersonation and exhaustion

2026-12-29 · macOS arm64, Node 24, Miniflare 5.20261217.1 and local workerd. Scope: `workers/signaling`, `packages/protocol`, `packages/lobby`. No remote host was contacted. Builds on `S-01a-service.md`.

## Fixed

**MEASURED** · `corepack pnpm exec vitest run workers/signaling --maxWorkers=4`. The tests of the first, third and fourth item failed before the fix. For the second, `model.mjs` had already calculated 86 minutes for one address.

- **Messages after a close.** The runtime goes on delivering messages of a client that never answers the close: 30,000 of 30,000 sent by a raw TCP client reached the room object, also after hibernation, outside every limit. Up to 150 are now ignored, because honest ones can still be on their way. Then the sender loses its seat, its invite pays 10 of 20 entries, and the object restarts, which ends the connection. The other seats resume.
- **One network and the day.** One address could reserve every room of a day. A group of networks now gets 10% of the room blocks and 20% with extensions, and the same of the relay leases. At the default share that is 45 rooms and 93 first leases. Refusals use the existing `daily` answer. The ledger row holds 64 counters per pool. A group is six bits of a daily hash of the IPv4 address or IPv6 /48, so no address is stored. No request or row was added.
- **Minus zero.** `{"type":"remove","seat":-0}` was accepted, and the decided GRANT could not be signed until the object left memory. It is now malformed.
- **Empty names.** Names of invisible characters only, and more hidden characters inside names, are refused. Emoji and scripts with joiners still work.

## Checked

**MEASURED**, with a modified client. The kick, ticket, rights and relay cases are in `workers/signaling/src/*.test.ts`. The Origin and input lists were one run of a script that is not kept.

- After a kick: old and rotated token, prepared ticket, link, code and the same proof again, all 403. After a refusal: ticket, token and a second `admit` fail. A refused visitor may knock again.
- A ticket works once, for 30 s, in its own room. Guests have no owner commands, cannot register another seat's key, and cannot consent for another seat.
- Origin: `null`, another scheme, a longer host, other case and a trailing slash are refused, as is a missing one. There are no cookies, so a foreign page has nothing to ride on.
- Input: nesting of 8,000 levels, prototype keys, duplicate keys, `1e999`, lone surrogates, empty and wrong relay frames get one answer each. Frames of 4 MB close their sender. The stored state stayed the same and the object did not restart.
- Relay: a forged sender, a wrong epoch and a removed member are refused.

**CALCULATED** · A code has 40 bits. With 385 rooms open by code, one address at 30 tries per minute hits one with a chance of 0.0015% per day, and all 100,000 free Worker requests of a day together with 0.0035%. A hit gives a knock, not a seat.

**BLOCKED** · Whether a restart ends such a connection on the real platform as it does in local workerd, the platform's rate limiter and `CF-Connecting-IP`, and billing.
