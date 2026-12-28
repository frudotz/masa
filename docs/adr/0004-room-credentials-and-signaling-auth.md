# ADR-0004: Room credentials and signaling authentication

Status: Proposed, revision 3. Date: 2026-12-28. Revision 1 is in git history (`6404dd3`). Finding ids from `docs/research/R-04-review.md` in brackets.

## Decision

### Credentials

| Credential | Form | Lifetime | Grants |
|---|---|---|---|
| Room id | DO id | room | routing only |
| Short code | 8 characters, 40 bits | room, rotatable | the right to **knock** |
| Invite secret | 128 random bits in the URL fragment | until rotated or kick | a free seat in an unlocked room |
| Resume token | 256 random bits chosen by the client | rotates on use | the same seat |
| WebSocket ticket | 128 random bits | 30 s, once | one socket for one seat and generation |

The server stores SHA-256 hashes only. An authenticated socket is the connection; the room session, and the seat key bound to it, outlive reconnects [N8]. HTTP is `create`, `join`, `resume`, `health`; everything else travels on the socket.

### Join
- Link `/j#<roomId>.<secret>`. The first script reads it and clears the address bar. Values go in POST bodies, never in paths.
- Code: creates a knock tied to room, nickname, the client's resume hash and a 60 s limit. The owner accepts or rejects; the client polls its knock with the same proof, at most every 3 s. No SDP or roster before acceptance.
- Acceptance and joining re-check lock, capacity, invite generation and expiry in **one transaction** and reserve one seat once [K3]. A retry needs the same proof and returns the seat only while it is still valid.
- All refusals look the same.

### Resume [K4, K5]
- The client stores `{current, next}` and sends `{current, H(next)}`. Match: store `H(next)`, generation + 1, new ticket. Already rotated to the same `next`: same generation, and **the earlier ticket is cancelled**.
- Anything else is refused with a generic error and **changes nothing**. A late duplicate cannot freeze a seat.
- One valid ticket per seat. Accepting a socket checks room, seat, generation, expiry and unused state and consumes the ticket in one transaction, then attaches the socket. A crash in between is recovered by a new resume.
- One active connection id per seat. Every message is checked against it; an older socket is closed with 4001 and does not reconnect by itself. A Web Lock keeps one active tab.

### Socket and peers
- The ticket travels in `Sec-WebSocket-Protocol`. Origin allowlist and ticket shape are checked before the DO is called.
- The DO stamps the sender seat on every signaling message. One `RTCPeerConnection` per seat pair; identity comes from the connection, never from a field.
- **The DO is trusted for identity.** The invite HMAC and the signed DTLS fingerprint of revision 1 are removed: they had gaps after migration, reload and code joins [K1, K2] and protected only against the project's own signaling service. The privacy notice states that a compromised signaling service could sit between players.

### Revocation and storage
- Kick: delete seat, token and tickets, close the socket, rotate invite and code, tell peers to close. In a hidden-information match, kicking a guest ends the match. Lock: no joins or knocks, resume still works.
- IndexedDB: resume token, key, own votes and log. Memory only: tickets, invite secret (the owner keeps it to show the link). Deleted on leave, kick or expiry. XSS would expose one seat in one room; CSP, text-only chat and no third-party scripts are the prevention.

## Accepted risks
- T-16 in the threat model (malicious signaling) is accepted, not mitigated. Tests S-07 and S-08 are withdrawn.
- T-15: one attacker can use up the free daily quota. Not solvable in code.
