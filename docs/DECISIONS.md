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
| Serverless connection | ADR-0008 | none | owner mandate, R-08 | project owner |
| Licence | AGPL-3.0-only, plus author attribution under section 7(b) in `NOTICE.md`. The UI must show the attribution and a link to the source (section 13), so the source has to be reachable by users at release | MIT, Apache-2.0 | owner, 2026-12-28 | project owner |
| Repository | public since 2026-12-28; commits, pushes, PRs, merges and GitHub Actions on standard runners approved; deploys are not | none | owner, 2026-12-28 | project owner |
| Cloudflare account | the owner states it is on Workers Free | none | owner, 2026-12-28 | project owner |
| G1 test link | a temporary free `cloudflared` link is approved for the real network test | none | owner, 2026-12-28 | project owner |
| Card dealer | host deals; the DO dealer option is closed for the MVP because it would spend scarce free rows | DO dealer | R-06 | project owner to confirm the trust text |
| Familiar games | Games keep the classic boards and rules people know: Kızma Birader, Amiral Battı, the common colour-card game. This replaces the "original geometry" and "original card game" wording in master plan 6.1 to 6.3. Product names of others, logos, artwork, card faces and rule text stay out; ours are our own | the invented race with a branching map and the card proposal "Kemer", both rejected | owner, 2026-12-28 | project owner |
| Visual design | Second design round approved as shown: one kitchen table as theme for the general pages, each game drawn from its own object (`experiments/p10-identity/v2`, branch `feat/P-10-design-2`) | the first three directions, one skin over all games | owner, 2026-12-28 | project owner |
| Rule options | Real differences between house rules are chosen by the players when they create a room. Only source-confirmed forms that people play, the most common one as default. Batak first: trump named by the bidder or always spades, pairs, 11 or 5 deals | one fixed form per game | owner, 2026-12-29 | project owner |
| Which games | Release with the ten existing games. Pool, trivia territory, trade city, draw and guess and the hidden role game come in later versions (`docs/backlog/later.md`). No Mahjong; this replaces G-09 in the master plan | games that Turkish friend groups do not play | owner, 2026-12-29 | project owner |
