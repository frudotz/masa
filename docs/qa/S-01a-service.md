# S-01a · Local room service and quota checks

2026-12-29 · macOS arm64, Node 24.24.0, pnpm 11.29.1, Miniflare 5.20261217.1 and local workerd.

**MEASURED** · `corepack pnpm test --maxWorkers=4`, one regression case per fix.

- A warm room recorded 15 rows against its allowance and the same lifecycle with three evictions recorded 12. Both now reserve two possible alarm writes per empty period in the existing state write. Unused reservations stay charged. No extra alarm or write.
- A room crossing the relay warning threshold now reports scarcity in its next view and clears it on the next day's reservation. The test includes eviction.
- The lobby now returns false for both idle frames and leave messages on a closing socket.
- The Wrangler check now rejects a zero decimal account share. Both shipped configurations passed `scripts/check-zero-cost`.

**MEASURED** · One local Pages-origin test covered the default and configured service, a missing Origin, POST response headers and a socket upgrade. Five broadcast round trips covered one through five recipients, with 788 payload bytes each at five.

**MEASURED** · `MEASURE=1 corepack pnpm exec vitest run workers/signaling/src/cost.test.ts --disable-console-intercept -t 'a room with|a relayed match with|an idle room'`. One lifecycle and one 150-move match per size from two to six seats. Six seats used 16 Worker requests, 22.25 DO request equivalents and 41 measured rows before later code deletion. Relay added four leases, 64 DO request equivalents and eight rows. One idle room hibernated with zero messages or writes over 12 seconds.

**MEASURED** · Five targeted Chromium cases covered direct play after service loss, relay play, relay unavailability and local games with one and five bots. The direct fixture uses an empty ICE server list.

```sh
corepack pnpm test:e2e packages/network/browser/table.spec.ts tests/security/quota.spec.ts --project=chromium --workers=1 -g 'a direct match ends properly|two seats play to the result over the relay|relay only without a relay'
corepack pnpm test:e2e apps/web/e2e/matches.spec.ts --project=chromium --workers=1 -g 'checkers with 1 bot|color-cards with 5 bot'
```

**BLOCKED** · Local tests cannot measure provider billing, rows deleted by `deleteAll()`, real network conditions or physical devices. Scope was functional correctness and accounting.
