# ADR-0008: Manual connection without a signaling server

Status: Accepted in principle by owner mandate, 2026-12-28. Details depend on R-08.

## Decision
- The host creates one offer per guest and shares it as a QR code or text. The guest returns an answer the same way. Candidates are gathered first and included, so one exchange per guest is enough.
- The format is compact, versioned, size-limited and strictly parsed; the SDP is rebuilt from fields, never accepted as free text.
- Codes contain network addresses and connection secrets. The UI says: send them only to the person you want to play with. They are used once, never stored or logged.
- STUN is optional. Without it the mode makes no server call at all, but works only inside one network.
- Two players first. Three and four use the same star, one exchange per guest.

## Limits the UI must state
- No relay: strict or carrier NATs can make it impossible. Two devices on one Wi-Fi may also fail, if the browser hides local addresses and the router does not help.
- The page must stay open on both sides during the exchange. The answer must come back quickly; R-08 measures the time.
- No room code, late join or automatic reconnect. A lost connection needs a new exchange. Reloading loses it.
- No Durable Object, so no arbiter: no host migration, and with three or more players the host vouches for the other players' keys.
- Turkish text: "Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin."
