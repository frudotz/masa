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

Not measured: DO active time. The budget is 94 active seconds per room at 1,075 rooms/day. It is an allowance, not a cost. It should hold with hibernation and no timers, and one non-hibernating object uses the daily allowance in about 28 hours. P-03 must measure it.

## Relay budget (zero-cost mandate, corrected after R-07)

TURN is forbidden and no longer modelled. With half of the account quota (ASSUMED): 429 rooms per day, of which up to 327 relayed 2-player or 218 relayed 4-player matches of 150 moves. The policy and constants are in ADR-0007; `node experiments/r06-cost/model.mjs [lease size]` prints the tables.

Corrections on the way, so that nobody reuses old figures:
- 483 rooms and 333 relayed matches (first version) ignored lease rounding, thresholds and the budget calls.
- 304 rooms and 170 to 206 matches (R-07 report) charged 94 s of active time per room. That figure was this model's left-over allowance, not a cost. It also gave relay 30% of the rows it does not need. R-07's code and results are unaffected; its constants are superseded by ADR-0007.

## A Durable Object dealer for card games

At 150 moves and 2 rows per move (ASSUMED) the capacity falls to about 300 matches/day for the whole account. Too expensive as an MVP default.

## Gate

Closed by the mandate: free plan only, direct first, capped WebSocket Relay as fallback, manual mode without a server.

Unsolved: about 1.2 requests per second exhaust the daily request quota for everybody, and code cannot prevent it because rejected requests count too. It costs availability, not money.
