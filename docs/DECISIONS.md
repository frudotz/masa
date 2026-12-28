# Decisions

**Owner mandate, 2026-12-28: monthly running cost is exactly 0.** It overrides every earlier statement about paid options. The owner told us to continue development under it. ADR-0001, 0006, 0007 and 0008 are accepted on that basis; 0002 to 0005 are the working design for Phase 1 and stay Proposed until confirmed. Date of all entries: 2026-12-28.

| Topic | Decision | Alternatives | Basis | Owner |
|---|---|---|---|---|
| Stack, hosting | ADR-0001 | Pages, hash routing, TypeScript 7 | R-01, R-03 | project owner |
| Trust per game | ADR-0002 rev. 3 | trusted fleet host, card audit, DO dealer | R-04, review | project owner |
| Commit and migration | ADR-0003 rev. 3 | majority quorum (rejected in review) | review, model | orchestrator proposes |
| Room credentials | ADR-0004 rev. 3 | cookies, invite HMAC | R-04, review | orchestrator proposes |
| Engine contract | ADR-0005 | plan section 5.1 | R-05 | orchestrator proposes |
| Connectivity | ADR-0006: direct, then capped WebSocket Relay, then manual | TURN (forbidden) | owner mandate, R-06 | project owner |
| Cost guard | ADR-0007: free plan is the guarantee, budget protects availability | paid plan, spend alerts (forbidden) | owner mandate, provider docs | project owner |
| Serverless connection | ADR-0008 | none | owner mandate, R-08 pending | project owner |
| Card dealer | host deals; the DO dealer option is closed for the MVP because it would spend scarce free rows | DO dealer | R-06 | project owner to confirm the trust text |
