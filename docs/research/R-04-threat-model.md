# R-04: Trust and threat model

Date: 2026-12-28. Status: design proposal, no product code. Decisions are in ADR-0002, ADR-0003 and ADR-0004.

Labels: **SOURCED** [n] = official page opened on 2026-12-28, listed in section 10. **MEASURED** = command and sample size given.
**ASSUMED** = not verified. All limits and timeouts are ASSUMED starting values unless labelled otherwise.

## Özet (proje sahibi için)

- Satranç, dama ve yarış oyununda her oyuncu kendi hamlesini imzalar. Kurucu başkasının adına hamle uyduramaz.
- Filo oyununda dağıtıcı yok. Yerleşim cihazda kalır, yanlış "ıska" cevabı anında yakalanır.
- Renk kartlarında kurucunun cihazı dağıtır ve kurucu elleri görebilir. Bu, oyuna başlamadan ekranda yazılmalı.
- İki kişilik oyunda kurucu devri yapılmaz: 120 saniye beklenir, dönmezse maç biter. MVP'de devir yalnız 3-4 kişilik
  yarış oyununda işe yarar.
- Ücretsiz kotada tek bir saldırgan günlük istek hakkını herkes için bitirebilir. Kendi alan adı olmadan buna karşı
  elimizdeki önlemler zayıf.
- TURN için sağlayıcı tarafında kesin harcama tavanı bulunamadı. "Sıfır fatura" şartı ile IP gizleyen mod çelişiyor.

## 1. Actors, assets and trust boundaries

Assets: hidden hands and fleet layouts, match integrity, seats, IP addresses, room secrets, the daily quota, TURN volume
(money), the Worker's keys.

```mermaid
flowchart LR
  subgraph S1[Boundary 1: static host]
    CDN[Static host: HTML and JS]
  end
  subgraph S2[Boundary 2: signaling operator]
    W[Worker: Origin, HMAC, limits] --> D[(Room Durable Object: seats, epoch, token hashes)]
  end
  subgraph S3[Boundary 3: relay operator]
    T[TURN]
  end
  subgraph B1[Boundary 4: host browser]
    H[Host: authority, own secrets, color-cards deck]
  end
  subgraph B2[Boundary 5: guest browser]
    G[Guest: own secrets, match log]
  end
  O[Outsider]
  CDN -->|code| H
  CDN -->|code| G
  H <-->|WSS: SDP, roster, epoch| W
  G <-->|WSS: SDP, roster, epoch| W
  D -->|issue and revoke credential| T
  H <==>|DTLS DataChannel: signed actions, ACK| G
  H <-.->|encrypted relay| T
  G <-.->|encrypted relay| T
  H -->|invite link, out of band| G
  O -->|code guesses, floods| W
```

The room's Durable Object is written **DO** below.

| Party | Can see | Can forge or do | Cannot do (with the ADRs) |
|---|---|---|---|
| Host | all public state, chat, IP of each guest, all color-cards hands | delay, drop, reorder, stop; abort dice or deal; claim clock values | forge another seat's action, choose dice alone, read a fleet layout |
| Guest | public state, own secrets, host's IP | stall, leave, withhold ACK, falsely suspect the host | act for another seat, see other guests' IP through the game |
| Spectator | public projection, host's IP | nothing in the match | count in a quorum, receive hidden data |
| Signaling Worker | all IPs, SDP, roster, nicknames, timing | refuse service, add seats, grant epochs, replace keys of code guests | read DataChannel content, pose as the host to a link guest |
| TURN provider | client IPs, timing, volume; content is DTLS-encrypted, SOURCED [9] | drop or slow traffic | read or change game data |
| Static host | visitor IP; GitHub logs it, SOURCED [22] | **everything**: it serves the code | nothing prevents this; see T-20 |
| Outsider with short code | that a room probably exists | knock, spam knocks | join, see roster or SDP |
| Outsider with invite | the lobby after joining | take a free seat until lock or kick | take an occupied seat |

## 2. Authority per MVP game

Details in ADR-0002.

| Game | Decision | Main reason |
|---|---|---|
| race-board | peer authority, signed actions, commit plus nonce dice | everything can be replayed |
| checkers, chess | peer authority, signed actions | two signatures settle almost every dispute |
| fleet | **no dealer**, one salted commitment per cell | the host is the opponent, so a trusted host would see the guest's layout |
| color-cards | host dealer with post-match audit, text shown before Ready | works at zero server cost; peeking stays possible |

The per-cell commitment improves on the plan, which expected false answers to be found only after the match. One salt per
cell is required: the secret is a single bit, so an unsalted hash could be guessed in two tries.

DO dealer cost: its first limit is probably stored rows, not messages. Free accounts get 100,000 rows written per day
[1], while 20 inbound messages count as one request [1]. Illustration with ASSUMED inputs (150 moves per match, 2 rows per
move): 300 rows per match, so about 330 matches per day before signaling uses any rows. R-06 must replace these inputs.

## 3. Dice

| Option | Host can bias | Detectable | Selective abort | Extra round trips |
|---|---|---|---|---|
| Host CSPRNG | yes, freely | no | not needed | 0 |
| Commit plus roller nonce (**chosen**) | only with the roller's help | yes | yes, visible | 0, or 1 when the host rolls |
| All seats contribute | only if all collude | yes | yes, by any seat | 1 to the slowest seat |

Selective abort cannot be removed. The authority learns the result first and can disconnect. The design removes the profit:
the same nonce stays valid on return, and a host that does not return loses its seat. Per mode:

- local and hotseat: device CSPRNG
- online open games: commit plus nonce
- color-cards: committed seed plus guest nonces
- server authority: server CSPRNG

## 4. Migration

Algorithm and invariants I1 to I12 are in ADR-0003. Main points:

- A DO lease alone does not prevent split-brain, because the old host plays over P2P. The DO's signed grant names the authority.
  ACKs from a quorum decide what counts. The two overlap, so an old host can never finish a move alone.
- Losing signaling while P2P works is not a reason to migrate. The DO needs enough guests to report P2P loss.
- If the DO still grants the epoch to somebody else, any guest hands the old host the signed grant. If no guest does,
  missing ACKs stop it within 10 s.
- Two players: no migration. Signed logs are compared, and neither side is believed because of its role.
- Hidden information: no migration in the MVP.

**MEASURED (model, not product code).** `epoch_model.py` from the appendix, Python 3.9.6, macOS, 200 random steps per run,
2 to 6 seats:

| Variant | Runs | Runs with a violation |
|---|---|---|
| full rules | 1,200,000 (6 seeds) | 0 |
| ignores quorums of older epochs | 100,000 | 21,929 |
| no OPEN entry | 100,000 | 38 |
| DO forgets old epochs when OPEN is sent, not when it is stable | 100,000 | 311 |
| no gate on unstable moves | 100,000 | 96,182 |

The fourth row was a real mistake in the first draft and was found by this model. Random runs are evidence, not proof.

## 5. Credentials

Details in ADR-0004. Reasons worth keeping:

- **Short code.** 40 bits. With 1,000 live rooms and the whole daily quota of 100,000 guesses, the chance of any hit is about
  0.009% per day (calculated). A hit only allows a knock.
- **Invite.** Fragments are removed from the Referer header, SOURCED [18]. The chat app that carries the link still sees it.
- **Rotation.** The client picks the next token, so a lost response is a retry. Reuse of an old token warns the owner.
- **Malicious signaling.** WebRTC trusts signaling for identity. RFC 8826 says an active attack by the calling service is
  extremely hard to prevent without separate verification [14]. The invite secret is that separate channel, for link guests only.
- **Malicious host.** It gains no extra access from fingerprint tricks, because it is already an endpoint. What it could forge
  is other players' actions, and action signatures stop that.
- **Lost storage.** A guest without its resume token needs the owner's approval to get the seat back.

## 6. IP exposure, relay-only mode and logging

| Observer | Direct | Guest uses relay-only |
|---|---|---|
| Host | guest's IP | relay address only |
| Guest | host's IP | host's IP, unless the host also uses relay-only |
| Other guests | nothing, star topology | nothing |
| Signaling | all | all |
| TURN | none unless used | the guest's IP, and the address of a peer that connects directly |

- `iceTransportPolicy: "relay"` restricts ICE to relay candidates, SOURCED [16]. Each player protects only their own address.
- **Fail closed:** if TURN is off or over quota, relay-only shows "not available". It never falls back to a direct connection.
- Relay-only must be selectable before joining. Changing it later needs a new connection.
- No SDP or ICE is sent before the owner accepts a knock.

Logging rules:

1. Workers Logs is on by default for new Workers. Invocation logs contain the URL and request headers, and the documented
   redaction list does not include IP headers, SOURCED [8]. Set `observability.logs.invocation_logs = false` and
   `redact_query_string = true`.
2. Use one logger with an allowlist: event name, error code, protocol version, counters, hashed room id with a daily key.
3. Never log: tokens, codes, invite links, IPs, SDP, ICE, nicknames, chat, actions, hands, seeds, request bodies.
4. Rate-limit keys use `HMAC(daily key, IP)`, with IPv6 cut to /64. They are not stored in the DO.
5. The local debug panel shows candidate **types** only. Export needs a click and shows the content first.
6. TURN `customIdentifier` is a random room pseudonym. The provider also asks for no personal data there [10].

## 7. Abuse on the free quota

### Facts

- 100,000 Worker requests per day **per account**, reset at 00:00 UTC, then error 1027. SOURCED [4]. That is an average of
  1.16 requests per second. Other projects in the same account share it.
- Requests are counted when they reach the Worker [5], so answering 429 from Worker code still uses quota.
- If the daily limit for rows read or written is exceeded, SQLite-backed DOs **cannot start** until the reset. SOURCED [1].
- 13,000 GB-s of DO duration per day [1] is about 28 hours of active time at the billed 128 MB (calculated).
- The Worker rate limit binding is approximate and counts per Cloudflare location. SOURCED [6].
- The free plan's WAF rate limiting has 1 rule, by IP, over 10 s. SOURCED [7]. It needs an own zone (ASSUMED).
- TURN: 1,000 GB free, then 0.05 USD/GB [9]. Spending limits exist for Workers and DOs only, and even those do not guarantee a
  maximum invoice. SOURCED [11]. No TURN cap was found.
- TURN may drop packets above 50 to 100 Mbps per client [9]. At 100 Mbps one client uses 1,000 GB in about 22 hours (calculated).

### Limits

| Limit | Value | Enforced in |
|---|---|---|
| Create room per IP | 5 per minute | rate limit binding |
| Join, knock, resume per IP | 30 per minute (shared mobile IPs need room) | rate limit binding |
| Rooms per day, whole service | 1,500 until R-06 gives a figure | one budget DO, on create only |
| Seats / spectators / open knocks per room | 6 / 4 / 3 | room DO |
| WebSocket messages per socket | 60 per 10 s, then close; 600 per minute per room | room DO |
| Signaling message size | 16 KiB; SDP 12 KiB; 40 ICE candidates per negotiation | room DO, before parsing |
| JSON depth / keys / array length | 8 / 64 / 256 | shared schema |
| P2P normal message / frame / reassembled | 4 KiB / 16 KiB / 256 KiB | every client |
| P2P messages per peer | 30 per s, then mute; drop the peer after 10 s | every client |
| Chat | 300 characters, 5 per 10 s | every client |
| Resumes per seat | 10 per 10 minutes | room DO |
| TURN | after direct failure or relay-only; 1 live credential per seat, 4 per hour, 1 h life | room DO |
| Room life | 30 minutes empty, 12 h maximum, one alarm | room DO |

At 70% of any daily limit: no new rooms. At 85%: no new TURN credentials or knocks. At 95%: only resume and migration.

### What remains unsolved

1. **One attacker can still take the service down for the day.** The thresholds above act after the request was counted. The
   free WAF rule does not close the gap: a limit of 12 requests per 10 s still allows 103,680 per day from one IP (calculated).
   A distributed attacker is not affected by an IP limit at all.
2. Best available mitigation: an own domain on Cloudflare, API and site in the same zone, and a WAF challenge on `/v1/*`.
   Turnstile pre-clearance lets real visitors pass that challenge. It is on the free plan and tied to the zone, SOURCED [12] [13].
   That a blocked request does not count as a Worker request is ASSUMED and needs a test on a real zone. Cost: a domain, a
   third-party script, and no protection for a GitHub Pages site on another domain.
3. A paid Workers plan replaces the daily outage by a bill. That is an owner decision.
4. During an outage running P2P matches continue. New rooms, reconnects and migration do not work. The UI must say so.

## 8. Threat table

Severity: H = breaks secrets, seats, money or the whole service. M = breaks one match. L = nuisance. "Plan" marks a section 8.1 row.

| Id | Threat | Sev | Control | Residual risk | Tests | Phase |
|---|---|---|---|---|---|---|
| T-01 | Plan: room code guessing and enumeration | M | 40-bit code gives a knock only; same error for all; limits; TTL | knock spam in a found room | S-01, S-02 | 1 |
| T-02 | Plan: signaling from outside the room | H | Origin allowlist, ticket with HMAC, server-stamped sender, room-only routing | scripts can fake Origin, but need a ticket | S-03, S-04 | 1 |
| T-03 | Plan: identity spoofing | H | resume token, seat key, identity from the connection | stolen device or XSS | S-05, S-06 | 1 |
| T-04 | Plan: replay, duplicates, split-brain | H | matchId, actionId, hash chain, epochs, ACK quorum, signed grants | one pending move may roll back | M-01 to M-09 | 1 |
| T-05 | Plan: hidden state leak | H | per-viewer projection, fleet layout stays local, no private data in logs | the color-cards host | H-01 to H-03 | 1, 2 |
| T-06 | Plan: manipulated host | M | signed actions, replay, deal audit, shown trust text | peeking in color-cards, stalling, clock | H-04, H-05, M-05, M-10 | 1, 2 |
| T-07 | Plan: dice or shuffle manipulation | M | commit plus nonce, committed deck seed | host and roller collusion, visible abort | R-01 to R-04 | 1, 2 |
| T-08 | Plan: XSS and chat injection | H | text nodes only, strict CSP, no third-party scripts, nickname filter | browser or dependency bug | X-01, X-02 | 1 |
| T-09 | Plan: CSRF and token leak | H | no cookies, POST bodies, CORS allowlist, no-referrer, fragment cleared | browser history sync, chat apps | X-03, X-04 | 1 |
| T-10 | Plan: payload flood, CPU and memory | M | size check before parsing, schema, queue limits, slow-peer drop | a peer can still waste bandwidth | D-01 to D-03 | 1 |
| T-11 | Plan: TURN abuse | H | seat-bound credential, 1 h life, revoke on kick, usage watch, kill switch | no provider cap; usable as a relay until revoked | D-04, D-05 | 1 |
| T-12 | Plan: IP privacy | M | notice, relay-only that fails closed, no SDP before approval | providers see IPs; the host's IP is visible by default | P-01, P-02 | 1 |
| T-13 | Plan: package and CI supply chain | H | lockfile, pinned actions, audit, SBOM, secret scan, least privilege | a malicious update before detection | C-01, C-02 | 1 |
| T-14 | Plan: room owner abuse | L | visible kick and lock, leave at any time, local mute and block | the owner can always kick | A-01, A-02 | 1 |
| T-15 | Daily quota or row limit exhausted | H | section 7, budget DO, thresholds, optional WAF challenge | **unsolved on the free plan** | D-06, D-07 | 1 |
| T-16 | Malicious signaling places itself between players | H | seat-signed fingerprint, invite-derived HMAC | code guests are not protected; a link guest colluding with signaling knows the same secret | S-07, S-08 | 1 |
| T-17 | Resume token theft, two tabs, lost response | M | client-chosen rotation, Web Lock, `sessionGen` | an old token can force owner approval | S-09 to S-11 | 1 |
| T-18 | Old authority continues after a new grant | M | relayed signed grant, no ACKs, self-suspend | up to 10 s of "pending" | M-06, M-07 | 1 |
| T-19 | Two players disagree after a drop | M | signed logs, opponent's ACK decides | clocks; a player may still refuse | M-08 | 1 |
| T-20 | Static host or its account serves altered code | H | protected deploy, artifact hash, no third-party scripts | **no technical control for a normal visitor** | C-03 | 1 |
| T-21 | Same origin shared with other sites on `<owner>.github.io` | M | own domain or Cloudflare Pages for production | GitHub Pages remains weaker | X-05 | 1 |
| T-22 | Platform logs collect IPs | M | invocation logs off, allowlist logger | provider's internal logs | P-03 | 1 |
| T-23 | Fleet player lies or hides an illegal layout | M | per-cell commitment, winner must reveal | a refusal ends without a result | H-06, H-07 | 2 |
| T-24 | WebSocket relay fallback exposes game data and burns quota | H | off in the MVP; later only with end-to-end encryption | players without P2P or TURN cannot play | P-04 | 1 |
| T-25 | False suspicion removes an honest host | L | needs `n - q(n) + 1` guests; signed actions limit the gain | colluding guests can do it | M-04 | 1 |

### Test list for P-07

| Id | Test | Expected |
|---|---|---|
| S-01 | Unknown, expired, locked and wrong-proof joins | identical status and body, similar timing |
| S-02 | 4th open knock; knock after 60 s | rejected; expired, and no SDP was ever sent |
| S-03 | WebSocket with foreign or missing Origin | rejected before the DO is called |
| S-04 | Ticket reused, expired, or for another room or seat | rejected, seat unchanged |
| S-05 | `senderId` of another seat in P2P and WS messages | ignored or rejected, sender counted |
| S-06 | Action signed with the wrong seat key | rejected by the authority **and** by other guests |
| S-07 | Signaling swaps the DTLS fingerprint | connection refused |
| S-08 | Signaling swaps seat key and fingerprint | link guest refuses; code guest connects (documented) |
| S-09 | Drop the resume response, retry the same request | same seat, exactly one rotation |
| S-10 | Two tabs resume in parallel | one live socket, no reconnect loop |
| S-11 | Old token used while the seat is online, and while offline | rejected with warning; seat frozen |
| M-01 | Property: random partitions, crashes and claims, 1,000+ runs per invariant | I1 to I5 and I8 to I10 hold |
| M-02 | Same `actionId` sent 10 times across an epoch change | one state change |
| M-03 | 100 parallel claims for one epoch | one grant, others get the current one |
| M-04 | Too few suspects; suspects while the host has quorum | no grant |
| M-05 | Host inserts, changes or removes a guest's move | every client detects it |
| M-06 | P2P works, host signaling is cut, grant goes to another seat | old host steps down after the first message |
| M-07 | Same, but guests do not relay the grant | no stable commit, SUSPENDED within 10 s |
| M-08 | Two players: prefix, fork, ACK on one side, cleared storage | results as listed in ADR-0003 |
| M-09 | DO hibernates or restarts during a grant | epoch neither lost nor granted twice |
| M-10 | Hidden-information match loses its dealer | no grant, pause, end (I7) |
| H-01 | Canary card values searched in frames, logs, storage, caches and DOM of others | not found |
| H-02 | Spectator receives snapshots of every MVP game | public fields only |
| H-03 | Host UI during color-cards | other hands never rendered |
| H-04 | Host deals a card that does not match the seed | audit reports failure |
| H-05 | Modified host sends different commits to two guests | hash mismatch shown |
| H-06 | Fleet: false answer, wrong salt, swapped cell | detected on that shot |
| H-07 | Fleet: missing ship, overlap, refused reveal | win not granted |
| R-01 | Dice: change `p_k` after seeing the nonce | rejected |
| R-02 | Authority drops after the nonce and returns | same result opened |
| R-03 | Authority replaced after a pending roll | one result in the chain (I11) |
| R-04 | 60,000 rolls, chi-square test on the mapping | no bias at p < 0.001 |
| X-01 | Chat and nickname payload list | shown as text, no request sent |
| X-02 | Inline script, `eval` and foreign script under the production CSP | blocked |
| X-03 | Invite opened: address bar, Referer, requests, storage | `S` not present after load |
| X-04 | Cross-origin POST from a foreign page | blocked by CORS or Origin check |
| X-05 | Production origin serves only this app | release check |
| D-01 | Oversized, deeply nested and binary garbage on WS and P2P | closed without parsing, memory stable |
| D-02 | Slow peer with a growing `bufferedAmount` | dropped, others unaffected |
| D-03 | Message flood on one socket | closed; room still answers others |
| D-04 | Credential after kick | new allocations refused; effect on running ones recorded |
| D-05 | TURN kill switch, credential limit | no issuance; UI says so |
| D-06 | Simulated 70, 85 and 95% | behaviour as in section 7 |
| D-07 | Worker returns 1027 or DO start fails | running match continues, clear message |
| P-01 | Relay-only on, TURN off | connection refused, no direct attempt |
| P-02 | Relay-only SDP and candidates | no host or reflexive address |
| P-03 | Log output of a full match | no value from the forbidden list |
| P-04 | WebSocket relay flag | off in production config |
| C-01 | Lockfile, audit, SBOM and secret scan in CI | fails on a planted finding |
| C-02 | Fork PR | no secrets available |
| C-03 | Deployed files against the build manifest | hashes equal |
| A-01 | Kick, then resume, old link and old TURN credential | all fail |
| A-02 | Lock, then join; lock, then resume of a seated player | rejected; accepted |

BLOCKED in Phase 0: S-03 on a real edge, D-04, D-05, D-07 and the WAF question. They need a Cloudflare account and TURN key,
which this work package may not use.

## 9. Plan contradictions and infeasible points

1. **Zero spending against relay (sections 1.2, 3.1, 7.2 and 9.2).** Section 9.2 keeps paid-capable TURN off unless zero spending is
   guaranteed. No TURN cap was found, so a strict reading removes relay-only mode and players behind strict NATs.
2. **Lease against split-brain (4.4, 4.5).** An atomic lease alone cannot stop a host that still has P2P. Fixed in ADR-0003.
3. **Migration scope (4.5, 10.3).** Three MVP games have two players and color-cards is hidden-information. Migration helps
   only race-board with 3 or 4 players, yet it is among the most complex parts and a release gate.
4. **Trusted dealer for fleet (1.2, 5.2).** With two players the dealer is the opponent.
5. **Player count (1.3 against 2.2).** The MVP says 2 to 4 players, color-cards says 2 to 6.
6. **Short code (2.1 against 4.2).** Users join by code, but the code must not be a secret. Solved by owner approval. The endpoint
   also puts the code in the path, which reaches logs.
7. **Relay through the WebSocket (3.1).** It contradicts "game messages do not pass through signaling" (4.3). It also lets the
   operator read hidden data and spends the scarcest quota.
8. **Quota thresholds (9.2).** Restricting rooms at 70, 85 and 95% does not help when rejected requests also count.
9. **GitHub Pages as an equal target (1.1, 8.1).** `frame-ancestors` is ignored in a meta CSP, SOURCED [17]. Project sites share an
   origin (derived from the URL form in [22]). HttpOnly cookies and the WAF challenge do not fit it either.
10. **Card secrets in storage (10.1 against 4.5).** "The same authority returns" only works if the dealer stores the deck locally.
    The test must mean *other players'* storage.
11. **"No IP in logs" (8.2)** is not the platform default. See section 6.
12. **Chess clock (5.1, 6.2).** "All players can verify" does not hold for time.

CSP note: CSP Level 3 has a separate `webrtc` directive that allows or blocks WebRTC [17]. Do not count on `connect-src` to limit
WebRTC destinations (ASSUMED).

## 10. Sources (accessed 2026-12-28)

| n | URL | Used for |
|---|---|---|
| 1 | https://developers.cloudflare.com/durable-objects/platform/pricing/ | free limits, 20:1 messages, rows, start failure |
| 2 | https://developers.cloudflare.com/durable-objects/platform/known-issues/ | uniqueness is enforced on events and storage access |
| 3 | https://developers.cloudflare.com/durable-objects/best-practices/websockets/ | hibernation, attachments, lost memory |
| 4 | https://developers.cloudflare.com/workers/platform/limits/ | 100,000 per day, 1027, 10 ms CPU |
| 5 | https://developers.cloudflare.com/workers/platform/pricing/ | inbound requests are what is counted |
| 6 | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ | approximate, per location |
| 7 | https://developers.cloudflare.com/waf/rate-limiting-rules/ | free plan rule |
| 8 | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | defaults, logged fields, redaction |
| 9 | https://developers.cloudflare.com/realtime/turn/faq/ | price, visibility, throughput, expiry |
| 10 | https://developers.cloudflare.com/realtime/turn/generate-credentials/ | life of 60 s to 48 h, revoke call, identifier |
| 11 | https://developers.cloudflare.com/billing/manage/spend-management/ | which products have limits |
| 12 | https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/ | pre-clearance and zone rule |
| 13 | https://developers.cloudflare.com/turnstile/plans/ | free plan includes pre-clearance |
| 14 | https://www.rfc-editor.org/rfc/rfc8826.txt | attacks by the calling service |
| 15 | https://www.rfc-editor.org/rfc/rfc8827.txt | fingerprints, IP privacy |
| 16 | https://www.w3.org/TR/webrtc/ | relay policy, certificates |
| 17 | https://www.w3.org/TR/CSP3/ and https://html.spec.whatwg.org/multipage/semantics.html | `webrtc` directive, meta limits |
| 18 | https://www.w3.org/TR/referrer-policy/ | fragment removal |
| 19 | https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html | Origin, no tokens in URLs |
| 20 | https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html | storage readable by XSS |
| 21 | https://www.rfc-editor.org/rfc/rfc9700.txt | token rotation and reuse detection |
| 22 | https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages | URL form, IP logging |
| 23 | https://www.w3.org/TR/web-locks/ | one active tab |

ASSUMED and to be checked in Phase 1:

- non-extractable keys survive in IndexedDB on Safari, including private mode
- `Sec-WebSocket-Protocol` tickets work on all target browsers
- revoking a TURN credential ends running allocations
- signature and HMAC work fits 10 ms of Worker CPU
- the rate limit binding is available on the free plan (R-01)

## Appendix: epoch model

Save as `epoch_model.py`. Full rules: `python3 epoch_model.py full 200000 1 200`, with seeds 1 to 6. Other variants:
`no-old-quorum`, `no-open-entry`, `forget-on-open`, `no-gate`, each with `100000 1 200`.

```python
# Throwaway model of ADR-0003. usage: epoch_model.py <variant> <runs> <seed> <steps>
import random, sys
def q(n): return n // 2 + 1
def run(rng, variant, steps=int(sys.argv[4])):
    n = rng.randint(2, 6)
    cfg = {1: frozenset(range(n))}; holder = {1: 0}; opened = {1}; known_open = 1
    cur = [1] * n                       # highest epoch each seat has promised
    log = [((1, 'open'),)] * n          # entry = (epoch, id); all seats start equal
    sent = {1: [log[0]]}; acks = {}; stable = [log[0]]; uid = 0
    def need(e):
        base = [cfg[i] for i in range(known_at[e], e)]
        m = q(len(cfg[e]))
        return m if variant == 'no-old-quorum' else max([m] + [len(c) - q(len(c)) + 1 for c in base])
    known_at = {1: 1}
    def ack(e, l, j):
        s = acks.setdefault((e, l), set()); s.add(j)
        if len(s & cfg[e]) >= q(len(cfg[e])) and l not in stable:
            for f in opened:                # late stability is fine only if newer epochs already contain it
                if f > e: assert all(t[:len(l)] == l for t in sent[f]), 'I10 stale epoch committed outside new chain'
            for t in stable:
                k = min(len(t), len(l)); assert t[:k] == l[:k], 'I4 stable logs diverge'
            stable.append(l)
    for _ in range(steps):
        a = rng.choice(['propose', 'propose', 'deliver', 'deliver', 'deliver', 'grant', 'join', 'join', 'open', 'report'])
        top = max(cfg)
        if a == 'propose':
            e = rng.choice(sorted(opened)); h = holder[e]
            if cur[h] == e and (log[h][-1][0] == e or variant == 'no-open-entry') and (variant == 'no-gate' or log[h] in stable):
                uid += 1; log[h] += ((e, uid),)
                tail = next(i for i in range(len(log[h])) if log[h][:len(log[h]) - i] in stable)
                assert tail <= 1, 'I9 more than one unstable commit'
                sent[e].append(log[h]); ack(e, log[h], h)
        elif a == 'deliver':
            e = rng.choice(sorted(opened)); j = rng.choice(sorted(cfg[e])); l = rng.choice(sent[e])
            if cur[j] == e and (log[j][-1][0] < e or len(l) > len(log[j])):
                log[j] = l; ack(e, l, j)
        elif a == 'grant' and top < 6:
            m = frozenset(x for x in cfg[top] if rng.random() < .75)
            cfg[top + 1] = m; known_at[top + 1] = known_open
            if not m or len(m) < need(top + 1): del cfg[top + 1], known_at[top + 1]
            else: holder[top + 1] = rng.choice(sorted(m))
        elif a == 'join':
            j = rng.randrange(n); es = [e for e in cfg if e > cur[j] and j in cfg[e]]
            if es: cur[j] = rng.choice(es)
        elif a == 'open':
            for e in sorted(set(cfg) - opened):
                J = [j for j in cfg[e] if cur[j] == e]
                if holder[e] in J and len(J) >= need(e):
                    J = rng.sample(J, need(e)); J = J if holder[e] in J else J[1:] + [holder[e]]
                    base = max((log[j] for j in J), key=lambda l: (l[-1][0], len(l)))
                    h = holder[e]; log[h] = base if variant == 'no-open-entry' else base + ((e, 'open'),)
                    opened.add(e); sent[e] = [log[h]]; ack(e, log[h], h); break
        elif a == 'report':                  # DO forgets old configs only after a stable OPEN (or, broken: after any OPEN)
            known_open = max(opened) if variant == 'forget-on-open' else max(l[-1][0] for l in stable)
    return len(stable), len(opened)
if __name__ == '__main__':
    v, runs, seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); bad = {}; st = ep = 0
    for i in range(runs):
        try: s, o = run(random.Random(seed * 10**7 + i), v); st += s; ep += o
        except AssertionError as x: bad[str(x)] = bad.get(str(x), 0) + 1
    print(v, 'runs', runs, 'violations', bad, 'avg stable %.1f avg opened epochs %.1f' % (st / runs, ep / runs))
```
