# R-02 · WebRTC and signaling

**MEASURED · 2026-12-28.** On one Mac, the local host-star worked over UDP TURN in all three headless engines with the settings below. Direct connectivity depended on the engine and its settings. The browser matrix has real failures. Existing data channels carried an action and its acknowledgment while the guest signaling socket was closed. Authority transfer here means replacing the host and getting a new acknowledged action through. It does not reconcile game state.

**ASSUMED · Phase 1 recommendation.** Retain the host-star and the split between room signaling and gameplay. Require a measured fallback path and a visible connection error. Keep paid or unbounded relay off pending owner approval and R-06. Never require players to disable browser privacy features. This is a local experiment. Loopback and same-machine host paths do **not** predict internet latency, NAT success rates, mobile performance or production cost.

## Reproduction and evidence

**MEASURED.** From the repository root on macOS 27.2.1 arm64, Node 24.24.0, npm 11.21.3, Miniflare 5.20261217.1 with local workerd, Playwright 1.65.0, Chromium 158, Firefox 159, Playwright WebKit 27.2, turn-server 0.10.0. Package implementation through `8e6804e`. Run locally with browser downloads available.

```sh
cd experiments/r02-webrtc && npm ci && npm test && npm run bench
```

**MEASURED.** Strict TypeScript passed. The six tests passed, including 1,000 bounded-jitter draws, byte/backpressure checks, one Chromium negotiation with ICE delivered before the offer and simultaneous ICE restarts, and four Miniflare integration cases. The glare test verified a changed local ICE generation, one ignored offer and a delivered game message. The eviction test used `unsafeEvictDurableObject` with `webSockets: "hibernate"`. A new constructor ran, recovered SQLite state and two attachments, and routed READY on the original pair of sockets. This was forced object eviction, not a process restart. A second eviction after two competing claims preserved the epoch fence. Other checks covered Origin, invite, capacity, ticket reuse and expiry, resume rotation, lease expiry, actual alarm deletion, spoofing, illegal routes, invalid frames and size limits.

**MEASURED.** [matrix.json](../../experiments/r02-webrtc/results/matrix.json) contains clean lifecycles, [recovery.json](../../experiments/r02-webrtc/results/recovery.json) the fault runs and [summary.json](../../experiments/r02-webrtc/results/summary.json) their aggregates. `node lab/summary.ts` recomputes the summary from the raw files. The bench exits nonzero after recording a failed or blocked cell. Each trial uses a fresh Miniflare instance, one room and a new browser context per page. The TURN listener, relay addresses and allowed peers are loopback only. The harness creates temporary credentials in memory. Firefox used a package-local home after launch with the default home failed to find a profile. No real Safari or phone was used.

## Browser matrix

**MEASURED · npm run bench.** One room per mode and size in each row. Each triplet is ordered by 2, 3 and 4 players. Mixed pairs are host first. PASS requires both channels on every link, action ACKs, selected pair evidence, positive byte deltas for relay and room deletion. FAIL here means channels did not open within the 5.5 s wait after admission. The 32 runs include one extra minute-long Chromium relay run.

| Configuration | Direct | Relay only |
| --- | --- | --- |
| Chromium, mDNS hiding disabled in lab | PASS / PASS / PASS | PASS / PASS / PASS |
| Firefox, host obfuscation off and loopback enabled in lab | PASS / PASS / PASS | PASS / PASS / PASS |
| Playwright WebKit, default | FAIL / FAIL / FAIL | PASS / PASS / PASS |
| Chromium default control | FAIL / FAIL / FAIL | Not repeated |
| Firefox default control | FAIL / FAIL / FAIL | FAIL / FAIL / FAIL |
| Chromium lab → Firefox lab | PASS | PASS |
| Chromium lab → WebKit | FAIL | PASS |

**MEASURED.** WebKit exposed native RTCPeerConnection. Across the three WebKit-only direct trials, all 12 link endpoints reported zero host, mDNS and loopback candidates at timeout, ICE still new, with no gathering completion event observed. WebKit relay gathered a loopback relay at each endpoint and selected relay/relay. The six WebKit-only relay joins took 151–176 ms. Chromium default gathered mDNS hosts but remained new. Firefox default gathered mDNS hosts on direct, no relay on forced relay, and reached failed. These observations cannot isolate the cause of resolution or gathering failure. Direct Chromium lab used host/host on this machine, not a literal loopback candidate. [Engine settings](../../experiments/r02-webrtc/lab/engines.ts) are experimental controls.

## Timing and failures

**MEASURED · npm run bench, exit 1.** Matrix 19/32 PASS, 13/32 FAIL. Recovery 64/64 PASS. The table isolates the 30 three-player Chromium lab rooms per mode. All 60 of these rooms had exactly one winner, one rejected competing claim, a rejected stale signaling request and a rejected stale data-channel action. The two additional four-player rooms also passed these checks. Two-player runs omitted migration.

| Event | n per mode | Direct p50 / p95 ms | Relay p50 / p95 ms |
| --- | ---: | ---: | ---: |
| Guest join to game channel | 60 | 10.3 / 16.8 | 133.4 / 148.2 |
| First action RTT | 60 | 0.4 / 4.4 | 0.5 / 2.9 |
| Action RTT while signaling down | 30 | 0.3 / 1.1 | 0.6 / 1.0 |
| Signaling resume | 30 | 98.1 / 122.0 | 90.0 / 119.6 |
| Guest reload and seat resume | 30 | 34.2 / 48.9 | 164.8 / 188.9 |
| Host loss and epoch transfer | 30 | 28.0 / 37.5 | 148.3 / 167.7 |

**MEASURED · method.** Nearest-rank percentiles. Join starts before the guest POST and ends when the reliable channel opens or is received open. The host is already admitted. A separate check requires the lossy preview too. RTT uses the browser clock from send through receipt of a matching ACK. Only the first action per guest enters the comparative table. Guests in one room share a host and are correlated. Recovery uses the harness clock, including automation and detection. Signaling loss starts with closing the guest socket, sends an action while closed, resumes with jitter and ends at another ACK. Reload includes real page reload, script injection, rotating sessionStorage resume, fresh negotiation and ACK. Host loss starts with closing the host context. Two remaining guests issue claims concurrently after seeing the absence, then rebuild the star and acknowledge an action. These are clean close notifications, not network black holes.

## R-06 inputs

**MEASURED · npm run bench.** The following Chromium counts cover admission, WebSocket upgrades, ICE, gameplay, socket closure and the empty-room alarm. Each clean cell has one room per mode and size. Direct and relay matched for the fields shown. The two- and four-player recovery cases have one room per mode. Three-player samples are detailed above. Reconnect and reload rows are deltas including disconnection.

| Scenario, players | HTTP incl. upgrades | Upgrades | WS in / out | SQLite read / written | Alarms fired |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clean, 2 | 4 | 2 | 5 / 9 | 9 / 9 | 1 |
| Clean, 3 | 6 | 3 | 10 / 19 | 12 / 12 | 1 |
| Clean, 4 | 8 | 4 | 15 / 31 | 15 / 15 | 1 |
| Signaling resume, 2 / 3 / 4 | 2 | 1 | 0 / 3, 5, 7 | 3 / 3 | 0 |
| Page reload, 2 / 3 / 4 | 2 | 1 | 5 / 8, 10, 12 | 3 / 3 | 0 |
| Transfer, 3 | 0 | 0 | 8 / 11 | 2 / 2 | 0 |
| Full with both reconnects, 2 | 8 | 4 | 10 / 20 | 15 / 15 | 1 |
| Full with both reconnects and transfer, 3 | 10 | 5 | 23 / 43 | 19 / 19 | 1 |
| Full with both reconnects and transfer, 4 | 12 | 6 | 33 / 65 | 22 / 22 | 1 |

**MEASURED.** Firefox lab direct used 11, 22 and 33 inbound WS messages in its three clean rooms. Candidate counts matter. Use the per-trial fields `setup`, `lifecycle`, `reconnect`, `reload` and `transfer`. The last includes the stale-claim probe. The recovery lifecycle already includes those deltas. HTTP covers signaling only, excluding the blank harness document, test instrumentation and any future credential endpoint. WS counts are application messages. SQL values sum cursor rowsRead and rowsWritten including schema work, upserts and deletion. `alarmSets` counts scheduling calls separately from `alarms` invocations. Test instrumentation sent numeric deltas to a local service binding. No conversion into billable units or duration was attempted. Empty TTL was accelerated to 300 ms, seat lease 120 s, ticket 15 s. Longer sessions can incur additional alarms, eviction reads or restarts.

**MEASURED · selected path traffic.** All successful initial links resolved the transport's selected candidate-pair ID through getStats on both endpoints. Every forced relay pair was relay/relay. In 30 three-player Chromium relay rooms, one guest sent 30 consecutive actions each (900 actions total). The p50 and p95 of the 30 burst averages were both 422.93 bytes/action, measured by the difference of that guest's pair bytesSent + bytesReceived before and after each burst. A separate two-player Chromium relay trial sent six actions spaced 10 s apart in 60,002.8 ms and recorded **2,798 bytes** on that guest's pair. The six-action extrapolation from the burst median is 2,537.6 bytes. Use the paced sample separately.

**ASSUMED · traffic model.** One guest-to-host link, 256-byte padded JSON proposal and one small JSON ACK per turn, six turns/minute. No fan-out, voice, large snapshots or preview traffic. This is a browser pair counter proxy. It includes whatever transport traffic those counters attribute to the pair during the interval. It excludes setup outside the interval and does not measure TURN encapsulation, IP/UDP headers, provider accounting or both relay legs' billed egress. Do not sum both endpoints as independent payloads. A production estimate needs relay-side metering plus the actual game message distribution.

## Phase 1 decisions and remaining risks

**ASSUMED · design proposals.**

- Keep Origin validation, invite capability, single-use short ticket in the WS subprotocol, rotating seat resume and socket-derived identity. Redact subprotocol headers and bodies at every layer. Harden admission quotas, full schemas, replay protection, resume races and lost responses. The PoC stores capabilities in local SQLite, uses plain HTTP/WS on loopback and validates only the signaling envelope and basic payload shape. Require TLS and protected capability storage before any deployment.
- Keep the hibernating DO as epoch arbiter. A disconnected seat is reserved but this experiment permits immediate takeover when the host socket disappears. Add a grace period, quorum or checkpoint agreement and an explicit frozen state before changing authority. A partitioned peer cannot learn a new epoch until it reconnects. Stale frames are fenced after epoch adoption. Do not migrate hidden information with this mechanism. End safely if the trusted authority or a verifiable checkpoint is unavailable.
- Preserve ordered reliable game and unordered zero-retransmit preview. Limit frames to 4 KiB and the negotiated maximum, shed previews above 64 KiB queued and bound reliable waiting to 500 ms. Add application retry/idempotency, revision hashes, bounded snapshot chunks and slow-peer policy. Integrate automatic signaling loss detection and recovery orchestration. The harness explicitly invokes reconnect and claims. Test ICE failure timers on actual route changes.
- Evaluate short-lived TURN issuance, egress metering, quota enforcement and a kill switch separately. This server uses local UDP only. Production billing, TCP/TLS fallback, adversarial abuse, mobile power use and network transition success are unresolved.

## Owner-run validation

**BLOCKED · no authorized external endpoint, separate NATs, cellular path or physical devices in this lab.** The local package cannot serve remote phones. After separate approval, use an owner-controlled HTTPS/WSS test build and an authorized test relay. Keep only timings, outcome codes, aggregate bytes and pair types. Never export raw browser network dumps.

| Blocked scenario | ASSUMED manual procedure |
| --- | --- |
| Real NAT and CGNAT | Put the host on home broadband and the guest on a carrier-confirmed CGNAT connection. Run 30 fresh rooms each in direct-only and forced relay, then swap roles. Record attempted joins, failures, time to open, ACK RTT and selected types at both ends. Repeat on a UDP-restricted network with an approved TCP/TLS relay. |
| Wi-Fi to cellular | In a three-player room, send numbered actions every second, disable Wi-Fi on one phone, then restore it after 30 s. Repeat 30 times in each direction. Record last ACK, ICE restart, first resumed ACK, selected types, missed or duplicate actions and seat continuity. Repeat with the host switching networks. |
| Real iOS Safari and Android Chrome | Use physical phones as host and guest in turn, add a desktop third player, background for 30 s, foreground, reload within the lease, then close the host and race the two remaining claims. Try an old-epoch action and resume the former host. Verify one winner, one common revision, rejection of stale input and no duplicate seat. Repeat after lease expiry and verify refusal. |
