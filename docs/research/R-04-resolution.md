# R-04: resolution of the independent review

2026-12-28, orchestrator. All findings were read against the ADR text; experiments 2 and 3 of the review were re-run with identical results. None was disputed.

| Finding | Severity | Resolution |
|---|---|---|
| E1, E2 | BLOCKER | majority quorum replaced by unanimous durable votes; recovery signs a base instead of appending a move |
| E3 | HIGH | vote stored before it is sent; a seat that lost its store ends recovery |
| E4 | MEDIUM | DO accepts only full signature sets as evidence of an opened epoch |
| E5 | HIGH | result only from a committed entry |
| E6 | HIGH | explicit member removal for host or guest, no suspicion votes |
| E7 | MEDIUM | the freeze promise replaces the time-based expectation |
| A1, K1 | HIGH | room session key registered in the lobby, START binds it |
| A2 | MEDIUM | fixed contributor, one nonce per roll, no hash chain |
| A3 | HIGH | same secret on return; a leaver is out for good, re-roll visibly marked. **Residual:** a leaving host can void one roll |
| A4, A5 | MEDIUM | one layout commitment, both players open |
| A6, A7 | MEDIUM, HIGH | audit removed, no verifiable-shuffle claim |
| K2 | MEDIUM | invite HMAC removed; signaling is trusted |
| K3, K4, K5 | MEDIUM, HIGH, MEDIUM | single transaction, one ticket, unknown requests change nothing |

The threat table and test list in `R-04-threat-model.md` stay valid except: section 2 to 5 where they describe the old design; S-07, S-08, H-04 and H-06 are withdrawn; H-07 covers both players; M-01 to M-08 test J1 to J7; R-02 and R-03 follow ADR-0002 section 3.

## Second review (`R-04-review-2.md`)

Verdict on revision 2: all three ADRs ACCEPT WITH CHANGES, no blocker. Revision 3 applies every requested fix: N1 to N5 in ADR-0003 and the model, N6 and N7 in ADR-0002, N8 in ADR-0002 and ADR-0004. The model now also checks late certificates, per-recipient claims, incomplete openings and a forgotten base: 400,000 runs, 0 violations, 7 of 7 broken variants caught. Revision 3 was not sent to a third review; P-02 tests J1 to J7 and P-04's independent review cover the implementation.

## Effect of the zero-cost mandate

T-11 (TURN abuse) and tests D-04 and D-05 are replaced by relay abuse: membership, leases, size and rate limits, budget, kill switch. T-24 (WebSocket relay) is no longer "off in the MVP": it is on with seat-to-seat encryption and a cap (ADR-0006), and test P-04 becomes "no readable game data on the relay". P-01 and P-02 (relay-only) use the WebSocket Relay and fail closed when it is off.
