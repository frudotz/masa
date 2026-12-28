# R-02 addendum: default browser privacy settings

2026-12-28, orchestrator check. The R-02 matrix passes "direct" only with lab flags that expose host addresses. This checks what stock settings do. Same Mac, two contexts, candidate types only. `cd experiments/r02-webrtc && node lab/default-privacy-probe.mjs`

| Browser, stock settings | No STUN | With `stun.cloudflare.com` |
|---|---|---|
| Playwright Chromium 158 | 0/3 | 0/3, srflx gathered |
| Chrome 159 headless | 0/6 | 2/6, srflx/srflx |
| Chrome 159 headed | 0/3 | 1/3 |
| Chrome 159 headless, mailbox signaling, 10 parallel | 0/10 | 0/10 |
| Firefox 159 | 0/3 | 0/3, srflx gathered |
| Playwright WebKit 27.2 | 0/3, no candidates | 0/3, no candidates |

MEASURED: stock Chrome and Firefox gather server-reflexive candidates, and stock Chrome opened direct channels in 3 of 19 STUN attempts. ASSUMED: both peers sit behind one NAT, so success needs hairpinning by the router, and mDNS names did not resolve between contexts on this Mac. Neither says anything about two different homes.

Consequences:
- A STUN server is mandatory. Without it nothing connected with stock settings.
- **Two people on the same Wi-Fi, the most likely party setting, are at risk** if mDNS fails and the router does not hairpin. The real-device test must include it first.
- Direct success on stock browsers is **not proven**. This is the largest open risk of the P2P-first design.

BLOCKED: Mobile Safari's engine. The device tool listed no simulators on this Mac ("No ios devices were found on host local"). Playwright WebKit is not Safari, so its zero candidates decide nothing. A real iPhone is needed.
