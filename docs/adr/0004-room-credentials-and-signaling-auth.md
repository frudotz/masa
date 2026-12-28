# ADR-0004: Room credentials and signaling authentication

Status: Proposed. Date: 2026-12-28. Owner: R-04. Evidence labels and sources: `docs/research/R-04-threat-model.md`.

## Context

Guests have no account. The static site and the API are on different origins, so cookies are not a portable option.
Browsers cannot set an `Authorization` header on a WebSocket. Every HTTP call costs daily quota, so each credential must earn
its request.

## Decision

### 1. Credentials

| Credential | Form | Lifetime | Grants |
|---|---|---|---|
| Room id | Durable Object (DO) id string | room | routing only, not secret |
| Short code | 8 characters, Crockford base32, 40 bits | room, rotatable | the right to **knock** |
| Invite secret `S` | 128 random bits in the URL fragment | room, until kick or rotation | a seat, if one is free and the room is unlocked |
| Resume token | 256 random bits made by the client | rotates on each use | the same seat |
| WebSocket (WS) ticket | 128 random bits + expiry + HMAC tag | 30 s, single use | one socket for one seat and session |
| TURN credential | provider-issued | 1 h | relay use |

There is **no separate session token**: an authenticated WebSocket is the session. TURN, leave, kick, lock, SUSPECT and
transfer are WebSocket messages, not HTTP endpoints. The HTTP API is `create`, `join`, `resume` and `health`.
The server stores only SHA-256 hashes of secrets.

### 2. Joining

- **Link:** `https://<app>/#/j/<roomId>.<S>`. The first script reads the fragment, calls `history.replaceState`, then starts
  the router. The client derives `joinProof = HKDF(S, "join")` and `K_peer = HKDF(S, "peer")`. Only `joinProof` is sent.
- **Code:** creates a knock with a nickname. The room owner accepts or rejects. No SDP, roster or address is exchanged
  before acceptance. At most 3 open knocks per room, 60 s each.
- Room id, code and proofs go in the POST body, never in the path or query.
- Unknown room, wrong proof, expired and locked rooms return the same error.
- The client creates its resume token before calling, and sends its hash with a `joinId`. A retried join returns the same seat.

### 3. Resume and rotation

1. The client generates `next`, stores `{current, next}` in IndexedDB, then sends `{current, H(next)}`.
2. The server compares and swaps in one transaction:

| Server state | Action |
|---|---|
| `H(current)` equals the stored hash | store `H(next)`, `sessionGen + 1`, return a WS ticket |
| stored hash already equals `H(next)`, and `H(current)` is the previous hash | lost response: return a new ticket, no second rotation |
| anything else | reject and warn the seat and owner. If the seat is offline, freeze it until the owner approves |

Because the client chooses `next`, a lost response is a plain retry. No grace period with two valid tokens is needed.

### 4. Two tabs

- A Web Lock per room allows one active tab. A second tab shows "Open in another tab" and a "Continue here" button.
- The server allows one live socket per seat. A higher `sessionGen` closes the older socket with code 4001. A client that
  receives 4001 does not reconnect by itself, so two tabs cannot fight.
- Peers accept only the newest `sessionGen` of a seat, taken from the roster signed by the DO.

### 5. WebSocket handshake

- The ticket travels in `Sec-WebSocket-Protocol: party.v1, t.<ticket>`. The server echoes only `party.v1`.
- The Worker checks Origin allowlist, expiry and HMAC tag before it calls the DO. Garbage never wakes a room.
- The DO deletes the ticket in the same transaction that accepts the socket. There are no unauthenticated sockets.
- Origin checks stop other websites, not scripts. A non-browser client can send any Origin.

### 6. Binding a WebRTC peer to a seat

- Signaling stamps `from = seat` using the socket. Clients create one `RTCPeerConnection` per seat, and identity comes from
  that object. A `senderId` in a message is ignored.
- The seat key (ADR-0002) signs `{roomId, matchId, seat, sessionGen, peerSeat, DTLS fingerprint}`. The receiver checks it
  against the fingerprint in the SDP. The browser checks the certificate against that SDP during DTLS.
- The host also sends `HMAC(K_peer, roomId, seat, seatPublicKey, inviteGen)`. A guest who came by link **requires** it.
- A malicious signaling server does not know `K_peer`, so it cannot pose as the host to a link guest. Code guests do not
  have this protection and depend on the signaling server. Neither does a link guest if another
  link guest colludes with signaling, because both know the same `S`.

### 7. Revocation

| Action | Effect |
|---|---|
| Kick | delete seat and token, close socket, new epoch, new `inviteGen` and `S`, revoke TURN credential, signed roster tells peers to close |
| Lock | no joins or knocks; existing seats may still resume |
| Leave | same as kick, but the invite stays valid |
| New link | new `S` and code; seated players unaffected |

A kick cannot force a modified client to close a P2P connection to a colluding player.

### 8. Browser storage and XSS

- IndexedDB: resume token, non-extractable seat key, own match log. Not in localStorage, service worker cache or URLs.
- In memory only: WS ticket, TURN credential, `S` after joining. The owner's client keeps `S` in IndexedDB to show the link again.
- XSS wins while it runs: it can read the resume token, play as the user and use the seat key, although it cannot copy
  the key. Controls are prevention (CSP, text-only chat, no third-party scripts) and damage limits (one seat, one room).
- Delete all room data on leave, kick or expiry. "Clear my data" is available in settings.

## Consequences

- Changes plan section 4.2: `/v1/turn`, `/v1/leave` and `/v1/session` disappear, and `:code` leaves the path.
- A reconnect costs two HTTP requests: resume and WebSocket upgrade.
- The link format carries `S` split into two uses from day one. Adding that later would break old links.
- GitHub project sites of one owner share one origin and therefore this storage. Prefer Cloudflare Pages or an own domain.

## Alternatives rejected

- HttpOnly cookie: needs the site and API on the same site, which rules out GitHub Pages plus `workers.dev`.
- Ticket in the query string: URLs reach logs.
- Token in the first message: leaves unauthenticated sockets open inside the DO.
- Server-chosen next token: a lost response locks the player out or needs two valid tokens.
