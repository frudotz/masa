# ADR-0006: Connectivity

Status: Accepted by owner mandate (zero-cost constraint, 2026-12-28). Replaces the first version, which kept TURN as a later option. Evidence: R-01, R-02 and addendum, R-06.

## Decision
Order of paths, each shown to the user by name:
1. **Direct WebRTC**, host-star, with free public STUN (`stun.cloudflare.com`, no account, so nothing can be billed).
2. **WebSocket Relay** through the room's Durable Object, over the socket that already exists, when direct fails. Capped by ADR-0007 and switchable off.
3. **Manual mode** without any signaling server (ADR-0008), chosen by the user.
4. Otherwise an honest error, retry and local play.

**No TURN**, neither Cloudflare's nor a third party's: no spending cap exists or a payment method and account are needed.

### Relay rules
- One DO per room, hibernating sockets. The DO routes by seat and never parses game payloads. The host sends a broadcast once; the DO fans out, because outgoing messages are free.
- No rows are written per message. Counters live in the socket attachment and survive hibernation.
- Payloads are encrypted between seats with keys derived from the seat keys in the roster (ECDH, AES-GCM), so hands do not appear in server memory or logs in clear. This does not protect against a malicious signaling service, which is trusted for identity (ADR-0004).
- Turn-based reliable messages only. No previews, drawing, physics or voice over the relay. At most 4 KiB per message.
- Relay starts only after direct setup failed, and a room returns to direct when ICE succeeds later.

## Gate G1
Real devices, stock browsers, 30 rooms each: same Wi-Fi first, home to cellular, iPhone Safari. The result sets the expected relay share in the capacity model. It no longer decides whether a relay exists.

## Rejected
TURN of any provider, full mesh, relaying by default.
