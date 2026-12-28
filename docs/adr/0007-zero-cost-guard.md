# ADR-0007: Zero-cost guard

Status: Accepted by owner mandate, 2026-12-28.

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
- One Budget Durable Object **reserves the worst case in advance**: a fixed block per created room, and relay leases of 600 messages. It is asked only on room creation and lease, never per message. Unused reservations are not returned that day.
- Split: rooms 60%, relay 30%, reserve 10% for resume, leave and clean-up. Relay can never use up signaling.
- The four resources are tracked separately: Worker requests, DO requests, DO active time, rows written.
- If the Budget DO fails or the count is unknown: no new rooms, no new relay leases.
- Days are UTC, as the provider's reset. Free limits do not carry over, so a month is at most 30 times a day.

| Budget used | Behaviour |
|---|---|
| 70% | relay leases only for rooms already relayed; warning in the lobby |
| 85% | no new relay leases, no new rooms from codes |
| 95% | no new rooms; resume only |
| provider limit reached | server features off until 00:00 UTC; the UI says so and gives the time |

Running direct matches, local play, bots and the static site do not call the server and continue. A match that depends on the relay pauses and may be continued in manual mode or ended without a result.

### Capacity (MODEL, `experiments/r06-cost/model.mjs`)

| Account share left | Worst-case rooms per day | of which fully relayed 4-player matches, 150 moves |
|---:|---:|---:|
| 100% | 966 | up to 666 |
| **50%, default** | **483** | **up to 333** |
| 25% | 241 | up to 166 |
| 0%, used by others or by an attack | 0 | 0 |

Per month at the default: about 14,500 rooms. The per-message active time must stay under 51 ms; R-07 measures it.

## Known limits
- Provider analytics "should not be used as a measure for usage that Cloudflare uses for billing purposes", and free-plan availability of the needed data is not stated. They may inform, never guarantee.
- Other projects can use the shared quota without our counter seeing it. Then the provider's errors arrive early. The clients must handle that as a normal state.
- One attacker can exhaust the day. The outcome is an outage, never a bill.
