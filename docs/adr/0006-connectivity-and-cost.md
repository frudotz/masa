# ADR-0006: Connectivity and cost

Status: Proposed. Date: 2026-12-28. Evidence: R-01, R-02 and its addendum, R-06.

## Decision
- Host-star over WebRTC data channels: one reliable ordered channel and one lossy preview channel. Room signaling in one hibernating SQLite Durable Object per room, on the free plan.
- STUN is mandatory: `stun.cloudflare.com`, free and unlimited (SOURCED). Without STUN no stock browser connected in the lab.
- **TURN stays off in Phase 1.** It has no hard spending cap (SOURCED), so zero spending cannot be guaranteed. Relay-only mode is hidden while it is off.
- The transport has a `RelayPort` from the start, so TURN or a capped WebSocket relay can be added without touching games.
- Connection failure is shown as a failure, with the reason and a retry. Never a silent fallback.
- Planning capacity is 1,075 rooms per day. At 70% new rooms stop. The first limit is stored rows, so the alarm is set once per lifecycle step.

## Gate G1: real network test, first task of Phase 1 network work
Two and three real devices, stock browsers, 30 rooms each: **same Wi-Fi first**, then home to cellular, then iOS Safari. Decide the relay from the measured failure rate. The owner sets the acceptable rate; the proposal is that below 90% success a relay is needed before the MVP.

## Why the gate is early
Direct connections passed in the lab only with privacy flags disabled. With stock settings and STUN, Chrome connected in 3 of 19 attempts and Firefox in 0 of 3, both peers on one Mac. This proves nothing about two homes, but the P2P-first premise is unproven until G1.
