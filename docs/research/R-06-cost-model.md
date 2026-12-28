# R-06 · Cost model and decision gate

2026-12-28. Limits: SOURCED in R-01; the DO limits, 20:1 ratio, `setAlarm` row cost and start-up block were re-read independently on Cloudflare's pricing page the same day. Counts: MEASURED in R-02 (local workerd, not a Cloudflare bill). Reproduce with `node experiments/r06-cost/model.mjs`.

## Signaling (Workers + SQLite Durable Object, free plan)

One room = create, join, ICE, one signaling resume, one reload, one host transfer (3+ players), clean-up. ICE messages x3 is ASSUMED, because real devices send more candidates.

| Room | Worker requests | DO requests | Rows written incl. alarms | Rooms/day | First limit |
|---|---:|---:|---:|---:|---|
| 2 players | 8 | 10.5 | 23 | 4,347 | rows written |
| 3 players | 10 | 14.5 | 27 | 3,703 | rows written |
| 4 players | 12 | 18.0 | 31 | 3,225 | rows written |
| 4 players, everything x3 | 36 | 53.9 | 93 | **1,075** | rows written |

Use 1,075 rooms/day as the planning figure. A third of all rows are `setAlarm` calls; set the alarm once per lifecycle step to save them.

| Concurrent rooms | Rooms/day (ASSUMED 45 min per room, 6 busy hours) | Share of 1,075 | Fits |
|---:|---:|---:|---|
| 10 | 80 | 7% | yes |
| 100 | 800 | 74% | yes, above the 70% alarm |
| 1,000 | 8,000 | 744% | no |

Not measured: DO active time. The budget is 94 active seconds per room at 1,075 rooms/day. It should hold with hibernation and no timers, and one non-hibernating object uses the daily allowance in about 28 hours. P-03 must measure it.

## TURN

Fully relayed 4-player room, 6 actions per minute per player: about 7.3 MB per hour (422.93 B per action and ACK MEASURED; 1.5x overhead and both legs billed ASSUMED). 1,000 GB would cover about 137,000 such room-hours. **Normal play cannot realistically cause a bill. Abuse can:** one client at the documented 100 Mbps uses 1,000 GB in 22 hours, then costs about 54 USD per day. No provider cap was found for TURN (SOURCED: spend limits name only Workers and Durable Objects, plus AI Gateway per R-01). The FAQ does not say the 1,000 GB is monthly; the Realtime pricing page does, per R-01.

## A Durable Object dealer for card games

At 150 moves and 2 rows per move (ASSUMED) the capacity falls to about 300 matches/day for the whole account. Too expensive as an MVP default.

## Gate

| Option | Zero bill guaranteed | Consequence |
|---|---|---|
| **A. Free plan, STUN only, TURN off** | yes: the free plan returns errors, not charges | players behind strict NATs cannot connect; no relay-only mode |
| B. A + Cloudflare TURN with short credentials, seat-bound issuance, usage watcher | no | almost everybody connects; residual abuse risk |
| C. A + size- and count-capped WebSocket relay in the DO | yes | about 1 DO request per 20 messages plus duration; limited capacity, operator sees game data unless encrypted |

Recommendation: ship Phase 1 on **A** and keep the relay behind one adapter interface. The share of players who need a relay is unknown until the real-network test. Decide between B and C with that number.

Unsolved: about 1.2 requests per second exhaust the daily request quota for everybody, and code cannot prevent it because rejected requests count too. It costs availability, not money.
