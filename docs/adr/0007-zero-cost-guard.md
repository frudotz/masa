# ADR-0007: Zero-cost guard

Status: Accepted by owner mandate, 2026-12-28. Constants corrected after R-07 the same day.

## What actually prevents a bill
**The provider's free plan, not our counters.** SOURCED, read 2026-12-28:
- Over the daily request limit "Cloudflare returns Error 1027" ([limits](https://developers.cloudflare.com/workers/platform/limits/)). Over the Durable Object limits "further operations on your Durable Objects may fail with an error" ([pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)). No overage charge is described for the free plan.
- Static asset requests are "free and unlimited" unless the Worker runs first ([assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)).
- **Workers Paid is bought per account.** If another project already made this account Paid, use by this project could be billed.

NOT STATED in the pages read: that Workers Free never needs a payment method.

## Decision

### Deploy gate, blocks every remote deploy
1. The owner confirms in the dashboard that the account is on **Workers Free**. If it is Paid, this project does not go into that account.
2. The configuration contains only Workers, static assets, SQLite Durable Objects and optionally the rate-limit binding. A CI allowlist rejects any other binding, `usage_model`, paid limits and `run_worker_first` on asset paths.
3. Address is `*.workers.dev`, `*.pages.dev` or `*.github.io`. No domain purchase.
4. Dashboard check repeated before each release and recorded in the release notes.

### Budget: protects availability, not money
- `ACCOUNT_SHARE`, default 50%, is the part of the daily account quota this project may plan with. Other projects use the rest.
- One Budget Durable Object **reserves the worst case in advance**: a fixed block per created room, and relay leases of **300 messages** per room and UTC day. It is asked only on room creation and lease, never per message. Unused reservations are not returned that day. Each call costs one DO request and one row, and a lease one more row in the room, included below. One room may use at most 12 blocks and 40 leases, and one guest a third of that, in its whole life, so a hostile guest cannot spend the day's budget (P-03).
- The four resources are tracked separately and split by who needs them. Relay can never use up signaling.

| | Worker requests | DO requests | Rows written | Active time |
|---|---:|---:|---:|---:|
| Rooms / relay / reserve | 90 / 0 / 10% | 60 / 30 / 10% | 85 / 5 / 10% | 30 / 60 / 10% |
| Charge per room | 36 | 55 | 94 | 20 s ASSUMED |
| Charge per lease | 0 | 16 | 2 | 15.1 s ASSUMED |

- Since 2026-12-29 one group of networks (one of 64, from a daily hash of the IPv4 address or IPv6 /48; only counters are stored) gets at most 10% of the day's rooms and first leases, and 20% including what already runs. At the default share that is 45 rooms and 93 leases. This keeps one address from taking the whole day. Several networks together still can: then online rooms stop until the next day, as this ADR accepts.
- Refused and malformed requests cost quota too and are counted against the reserve.
- If the Budget DO fails or the count is unknown: no new rooms, no new relay leases.
- Days are UTC, as the provider's reset. Free limits do not carry over, so a month is at most 30 times a day.

| Budget used, per pool | Behaviour |
|---|---|
| 70% of relay | no new relayed matches, renewals for running ones continue; warning in the lobby |
| 85% of rooms | no new rooms from codes |
| 95% | rooms: resume only. Relay: no renewals |
| provider limit reached | server features off until 00:00 UTC; the UI says so and gives the time |

Running direct matches, local play, bots and the static site do not call the server and continue. A match that depends on the relay pauses and may be continued in manual mode or ended without a result.

### Capacity (MODEL, `experiments/r06-cost/model.mjs`)

| Account share left | Rooms per day | Relayed 2-player matches | or relayed 4-player matches |
|---:|---:|---:|---:|
| 100% | 858 | 656 | 437 |
| **50%, default** | **429** | **327** | **218** |
| 25% | 214 | 163 | 109 |
| 0%, used by others or by an attack | 0 | 0 | 0 |

Matches of 150 moves. Relayed matches are part of the rooms, not in addition. Per month at the default at most 30 x 429 = 12,870 rooms.

MEASURED in R-07 (local workerd): `players + 2` inbound messages per guest move, no rows per message, about 83 microseconds of CPU per message on average, no server messages from an idle room. The 50 ms per message planned above is therefore a wide margin, but billed active time stays BLOCKED until a real account is used.

## Known limits
- Provider analytics "should not be used as a measure for usage that Cloudflare uses for billing purposes", and free-plan availability of the needed data is not stated. They may inform, never guarantee.
- Other projects can use the shared quota without our counter seeing it. Then the provider's errors arrive early. The clients must handle that as a normal state.
- One attacker can exhaust the day. The outcome is an outage, never a bill.
