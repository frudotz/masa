# ADR-0008: Manual connection without a signaling server

Status: Accepted in principle by owner mandate, 2026-12-28. Amended after R-08.

## Decision
- The host creates one offer per guest and shares it as a QR code or text. The guest returns an answer the same way. Candidates are gathered first and included, so one exchange per guest is enough.
- The format is compact, versioned, size-limited and strictly parsed; the SDP is rebuilt from fields, never accepted as free text.
- Codes contain network addresses and connection secrets. The UI says: send them only to the person you want to play with. They are used once, never stored or logged.
- STUN is optional. Without it the mode makes no server call at all, but works only inside one network.
- The user chooses this mode; the app never switches to it by itself. Text is always offered next to the QR code, because codes with many addresses are dense (up to 455 bytes, QR version 17 in the samples).
- Two players first. Three and four use the same star, one exchange per guest.

## Limits the UI must state
- No relay: strict or carrier NATs can make it impossible. Two devices on one Wi-Fi may also fail, if the browser hides local addresses and the router does not help.
- The page must stay open on both sides during the exchange. Lab settings tolerated 120 s, but a stock Firefox guest gave up after about 5 s without STUN and 11 s with it (`docs/research/R-08-addendum.md`). That is shorter than a person needs, so P-09 must first prove that the guest can hold back the offer's candidates until the host has entered the answer. Until then the mode is experimental.
- No room code, late join or automatic reconnect. Reloading needs a new exchange. A short drop may recover by itself (12 s did, 45 s and 90 s did not, one run each), so the game pauses first and then offers a new exchange.
- No Durable Object, so no arbiter: no host migration, and with three or more players the host vouches for the other players' keys.
- Turkish text: "Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin."
