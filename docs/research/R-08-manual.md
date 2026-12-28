# R-08 · Manual WebRTC connection

**MEASURED · 2026-12-28.** One gathered offer and one gathered answer per guest completed an ordered turn exchange for two players and for a three-player host star in Chromium and Firefox with the R-02 lab settings. All default-browser baseline cells failed on this Mac. Every viable delayed-answer cell worked through 120 s. This experiment supports prototyping P-09 as an explicit advanced option. **ASSUMED** Stock phones on one Wi-Fi are the release gate.

## Reproduce

```sh
cd experiments/r08-manual
npm ci
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium firefox webkit
npm test
npm run sizes
npm run bench
npm run faults
npm run udp-fault
```

**MEASURED · environment for results below.** One Mac, macOS 27.2.1 arm64 (26B131), Node 24.24.0, npm 11.21.3, Playwright 1.65.0, headless Chromium 158.0.8127.18, Firefox 159.0 and Playwright WebKit 27.2. The measured run used installed Playwright binaries. Each page ran in its own new browser context. Chromium lab disables mDNS host hiding. Firefox lab disables host-address obfuscation and enables loopback. WebKit uses the same defaults in R-02 and R-08, so it was measured once per cell. Firefox uses a package-local home.

## Browser matrix

**MEASURED · `npm run bench`.** One new room per cell. The host creates a separate link per guest and applies each answer in sequence. Both ends of every ordered, reliable channel must open, each guest takes its turn in seat order, and the host receives every finish acknowledgment. Channel timeout was 6.5 s after applying the answers. The offer gathering timeout was 12 s.

| Browser and settings | 2 players, no STUN | 2 players, STUN | 3 players, no STUN | 3 players, STUN |
| --- | --- | --- | --- | --- |
| Chromium default | FAIL | FAIL | FAIL | FAIL |
| Chromium R-02 lab | PASS | PASS | PASS | PASS |
| Firefox default | FAIL | FAIL | FAIL | FAIL |
| Firefox R-02 lab | PASS | PASS | PASS | PASS |
| Playwright WebKit default, also the R-02 configuration | FAIL | FAIL | FAIL | FAIL |

**MEASURED · same run.** Chromium and Firefox default exchanged codes and reached the channel timeout. Both gathered mDNS host candidates without STUN, and both also gathered server-reflexive candidates with STUN. In the two default Firefox no-STUN rooms the first guest reached ICE `failed` about 5 s after its answer was ready despite prompt application. WebKit timed out making the offer in all four rooms, with zero candidate events on those offers. Across 40 attempted rooms, the run finished in 126.4 s with 28 PASS, 12 FAIL (exit 1), and 30 unattempted delay cells marked BLOCKED. Browser instrumentation captured 90 document loads, 90 bundle loads and zero other requests, WebSocket connections or uncaught page errors. This observes the browser HTTP/WebSocket request layer. ICE peer traffic, mDNS and STUN are below that layer. **SOURCED** Cloudflare STUN is free and available without a paid service (accessed 2026-12-28). [Cloudflare Realtime FAQ](https://developers.cloudflare.com/realtime/turn/faq/)

## Answer delay

**MEASURED · `npm run bench`.** One fresh two-player room per engine, STUN setting and delay. The clock starts when the guest has a fully gathered answer code and ends when the host calls `setRemoteDescription`. Delay rooms ran in parallel. Timings use both tabs' wall clock on the same Mac.

| Browser and settings | STUN | ≈5 s | ≈15 s | ≈30 s | ≈60 s | ≈120 s | Guest before answer applied |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Chromium R-02 lab | Off | PASS | PASS | PASS | PASS | PASS | `connected` |
| Chromium R-02 lab | On | PASS | PASS | PASS | PASS | PASS | `connected` |
| Firefox R-02 lab | Off | PASS | PASS | PASS | PASS | PASS | `checking` |
| Firefox R-02 lab | On | PASS | PASS | PASS | PASS | PASS | `checking` |
| Chromium, Firefox and WebKit default | Off and on | BLOCKED | BLOCKED | BLOCKED | BLOCKED | BLOCKED | Baseline failed |

**MEASURED.** Measured delays ranged from 5.024–5.065 s, 15.028–15.074 s, 30.044–30.071 s, 60.030–60.080 s and 120.049–120.086 s (four rooms per target). In all 20 delayed rooms with a viable baseline, the guest never entered `failed` and the single exchange completed. Chromium's early `connected` is its ICE state. The test still applied the answer and required gameplay to complete afterward. **BLOCKED** Recovery from guest `failed` during answer entry and a universal answer deadline. The viable cells did not reproduce that state, and successful runs ended at the largest scheduled delay. NAT, mobile backgrounding and cross-device behavior remain unmeasured.

## Codec and QR size

**MEASURED · `npm test`.** Five tests passed with 5,500 generated cases (2,000 arbitrary strings, 2,000 malformed frames with valid CRCs and 1,500 candidate mixtures with mutation checks). The versioned binary frame carries a 128-bit exchange ID, ICE credentials, SHA-256 fingerprint, setup role, SCTP port and message size, and compact candidate fields. The decoder emits remote SDP from a fixed template with one data-channel media section. Limits are 2,400 ASCII code characters, 4,800 raw pasted characters and 16 candidates. V1 supports host IPv4, IPv6 and mDNS plus server-reflexive candidates and eligible TCP host candidates. CRC catches accidental corruption. The exchange ID binds the answer to its offer in this page. Peer authentication depends on trusted code sharing.

**MEASURED · `npm run sizes`.** One synthetic vector per row, using representative short ICE credentials and candidate sets. Text is ASCII, so bytes and characters are equal. The canvas uses the same byte mode and correction level M.

| Candidate set | Count | Text (bytes) | QR M version | Modules per side |
| --- | ---: | ---: | ---: | ---: |
| One IPv4 host | 1 | 145 | 8 | 49 |
| One mDNS host | 1 | 189 | 10 | 57 |
| Dual-stack host | 2 | 179 | 9 | 53 |
| Dual stack, mDNS and STUN | 4 | 311 | 13 | 69 |
| Two interfaces, dual stack and STUN | 8 | 455 | 17 | 85 |

**MEASURED · baseline codes from `npm run bench`.** Chromium lab 155–197 bytes (12 codes, QR M V9–V10), Chromium default 199–241 (12, V10–V11), Firefox lab 249–277 (12, V11–V12), Firefox default 393–421 (12, V15–V16). WebKit generated no code. The 2,400-byte parser cap exceeds what fits one byte-mode QR at M, so the page can display text on its own.

**SOURCED** QR needs a four-module quiet zone on each side. Phone readers vary by model. **ASSUMED** V8–V10 are the first phone-screen targets. Test V11–V17 at large display size and keep copy/paste available for dense codes, small screens or readers that cannot return plain text. **BLOCKED** Scan success, scan time and a phone-screen maximum. No physical phones were available. [DENSO WAVE sizing](https://www.qrcode.com/en/howto/code.html), [DENSO WAVE FAQ](https://www.qrcode.com/en/faq.html) (accessed 2026-12-28).

## Wrong use and loss

**MEASURED · `npm run faults`, Chromium lab, one run.** PASS for rendering offer/answer QR canvases, answer-first at the guest, both peers creating, a different offer's answer, offer and answer reuse, truncation, and an invalid edit. Literal chat line breaks produce a dedicated error and the UI normalizes the text for a second submission, which connected. Guest reload closed the old channel on the host, and a fresh exchange completed a new game. The browser offline toggle was BLOCKED as a network-drop test because gameplay still reached the guest while offline.

**MEASURED · `npm run udp-fault`, Chromium lab, no STUN.** The same game ran through a local UDP fault injector that exchanged no signaling messages. The injector black-holed both directions while the host sent a turn. One fresh room each at 12.04, 45.04 and 90.04 s. The gate dropped 313, 427 and 427 datagrams, respectively, and forwarded zero during each outage. Both peers showed ICE `disconnected` while the data channels still reported open. The 12 s outage resumed and completed the game with the original code pair. The 45 s and 90 s outages delivered no turn within 7 s of restoring packets, and a fresh exchange completed a game in each case. No peer entered `failed` during the outage or restoration observation. **BLOCKED** Physical route changes. In-band ICE restart was outside this trial.

## ADR-0008 amendments and P-09

- **ASSUMED · timing language.** Keep both pages open and return the answer promptly. Remove any implication of a known short deadline. Keep the 12 s prototype gathering timeout separate from human copy time.
- **ASSUMED · loss language.** Reload or a connection that stays unusable requires a new exchange. A brief interruption can recover on its own. Pause play and offer a fresh exchange if traffic does not resume. A future in-band ICE restart depends on the channel still carrying negotiation messages. **SOURCED** An ICE restart requires a negotiated offer (accessed 2026-12-28). [W3C WebRTC](https://www.w3.org/TR/webrtc/#dom-rtcpeerconnection-restartice)
- **ASSUMED · STUN wording.** “No signaling server” applies in both modes. Without STUN the app configures no external discovery server, and the browser still performs local discovery and peer connectivity checks. Describe same-network reachability as a use case with no guarantee. Offer Cloudflare STUN as an explicit setting and measure the effect on real stock browsers before choosing its default.
- **ASSUMED · P-09.** Keep manual mode user-selected and start with two players. Retain text alongside QR, one code pair per guest and a fresh-exchange fallback. Enable the three-player star after stock-device validation and keep the ADR-0003 game/authority rules as a separate integration gate. The demo tests transport and a turn sequence, and leaves late join, host migration and match recovery out of scope.

**ASSUMED · UI copy (English).** “Send each code privately to the player you want to connect with. Keep both pages open and return the answer promptly. Direct connection can fail even on the same Wi-Fi. If the connection stays down or either page reloads, exchange new codes. If you still can’t connect, try playing with a room code.”

**ASSUMED · UI copy (Türkçe).** “Her kodu yalnızca bağlanmak istediğiniz oyuncuyla özel olarak paylaşın. İki sayfayı da açık tutun ve yanıt kodunu gecikmeden gönderin. Aynı Wi-Fi ağında bile doğrudan bağlantı kurulamayabilir. Bağlantı geri gelmezse veya sayfalardan biri yenilenirse yeni kodları karşılıklı paylaşın. Hâlâ bağlanamıyorsanız oda koduyla oynamayı deneyin.”

## Physical phones on one Wi-Fi

**BLOCKED · no physical iPhone or Android available.** **ASSUMED · procedure.**

1. Build with `npm ci && npm run build`. Serve `dist/` from an owner-authorized trusted HTTPS endpoint reachable from both phones over the test LAN. `npm run serve` is loopback-only for desktop work. Use stock Safari on an iPhone and stock Chrome on Android and start with both on the same Wi-Fi.
2. On one phone tap **Create as host**. On the other tap **Join as guest**. Scan the host's QR from its screen with a local reader that can copy plain text or paste the code privately. Return the guest's answer in the same way. Start the round and verify both pages finish after the guest's turn. Swap host and guest, then repeat with STUN enabled on both. For a three-player trial, choose two guests and apply each answer to the matching slot.
3. Repeat in fresh rooms with the host applying the gathered answer after 5, 15, 30, 60 and 120 s. With a viable link, reload a guest, then try short and sustained Wi-Fi interruptions in separate sessions, restoring Wi-Fi before checking whether the original channel resumes. Record counts, elapsed seconds, browser/OS models and state/error labels. Leave codes, QR images and network traces out of the report.
