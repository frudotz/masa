# R-05 deterministic game engine PoC

**ASSUMED — Proposed decision.** Carry the authority and viewer contract into P-02. Use open replay for games such as the race, and a trusted dealer with audience-specific replay for games such as the draw. Confirm wire schemas, retention, and identity binding before integration.

## Proposed contract against §5.1

| Evidence | Decision | Rationale |
| --- | --- | --- |
| ASSUMED | Use `GameModule<FullState, Action, Event, View, ProjectedEvent, Config, InitFacts>`. Keep `manifest`, `create`, `validate`, `reduce`, `project`, and `result`. Add `hasPlayer`, `decide`, `projectEvent`, and `reduceView`. | The authority validates membership and rules before asking for facts. An action expresses intent, such as rolling, drawing or playing an owned card. A committed event records a fact, such as a die face or the drawn card and a replacement pile order. Its common commit head records the authoritative tick. The initial hidden order is supplied as an initialization fact. |
| ASSUMED | Use incompatible `kind: "full"` and `kind: "view"` discriminants. Model the spectator as an explicit viewer with no hand. Bind a player viewer to the authenticated seat in the caller. | The UI, bot, replay export and spectator APIs can consume views and projected events. A missing seat receives public fields. A transport adapter must choose the viewer from connection context. |
| ASSUMED | Project each event before fan-out. Then replay it through `reduceView` starting from a per-viewer snapshot. | A draw carries the card only for the drawing player. The others see the actor, a masked card, and whether the discard pile was recycled. The order of the replenished pile stays within the authority. A played card is public. The open race has the same gameplay facts for all viewers, so anyone can independently replay the complete visible rules. |
| ASSUMED | Use discriminated outcomes and small stable reject codes. Treat malformed recovery records and failed replay integrity checks as recovery errors. | Game rejections cover malformed intent, wrong turn, illegal intent, match end and invalid authority facts. The runtime adds version, membership and match/epoch/revision fences, action ID validation and ID conflict. A successful retry returns its original acknowledgement. Diagnostic exceptions belong at the authority or local recovery boundary. |
| ASSUMED | Move §5.1 serialization into a shared canonical codec. | Hashes use a versioned, domain-separated SHA-256 over canonical UTF-8 JSON. The PoC accepts plain JSON with safe integers, rejects negative zero, orders object keys by UTF-16 code units, and checks byte equality when decoding. The hash includes the manifest ID/version and commit head. Games use integer arithmetic. P-02 should specify bounds, migrations and schema decoding. |

**ASSUMED — Commit and recovery.** The caller passes the authenticated actor separately from the proposal. The authority checks protocol version, match, current epoch and membership, then looks up the action ID within that actor's match. A canonical fingerprint covers the expected revision and intent. An identical retry returns the original ack even after later turns, after checkpoint recovery, or when retried under the new epoch. Reusing the ID with different proposal content returns an ID conflict. A previously unseen proposal must match the current revision and pass game validation before the authority supplies its tick and facts. The synchronous path constructs the next state, hash, receipt and entry before advancing the revision. The adapter persists authority entries and periodically replaces a prefix with a checkpoint containing state, head and receipts. Epoch advancement takes a fresh checkpoint and viewer snapshots as the base for the next tail. Match ownership and migration fencing belong to the transport and storage layers.

**ASSUMED — Hash and privacy boundary.** The authority hashes the complete state for private replay and checkpoint recovery. It sends only the viewer-scoped digest over that viewer's projected state, identity and head. A hidden-information client can recompute its own snapshot and projected transition hashes, detect gaps and compare the public spectator stream if it has access to that stream. A fair order, legal hidden deals and a consistent history across audiences remain dealer trust assumptions. Origin verification requires authenticated transport or signatures. The hidden-state hash, private event log, checkpoint and receipt index stay within the authority. A client replay stores the relevant projected stream.

**ASSUMED — Rejected alternatives.** An action passed directly to the reducer would force the reducer to generate or infer dice, shuffle order and time. A full-state broadcast or a state-only projector would expose hidden facts through snapshots or events. A full-state hash in the hidden client stream could expose low-entropy differences. Per-game serializers leave wire ordering and version changes to each module. Evicting all receipts at the checkpoint boundary would lose acknowledgements for delayed retries. A shared dice seed is unsuitable for a hidden deck.

**ASSUMED — Toy rules.** The race uses a 24-unit course for 2–4 players. A roll advances the marker and landing at a multiple of four adds two units. The draw uses 18 distinct numbered cards for 2–6 players, at most three in a hand. Players draw or play on their turn. An odd card scores one and an even card scores two. The first to 40 wins. When the pile is empty, the authority supplies a permutation of the discard pile. Both rule sets exist as test vehicles.

## Open dice commitment

**ASSUMED — Protocol shape.** Use a fixed seat order and a round scope that binds match, epoch, round, roster and both deadlines. A commitment binds the participant to a 32-byte nonce. After the full commitment set is present, opens are validated against their commitments. The outcome uses the roster-ordered contributions and rejection sampling for the six faces. The prototype accepts externally supplied nonces and ticks. A deployment would require high-entropy nonces, authenticated messages and a defined penalty or restart policy.

**MEASURED — Withheld final reveal.** `npm test` on the environment below ran one paired transcript example with identical commitments and first reveal. The complete transcript rolled. The transcript without the last reveal was pending at the deadline and aborted at the next tick. Two additional tests covered context binding, invalid openings, order and deadlines.

## Verification

**MEASURED — Environment.** `node --version`, `npm --version`, `uname -sm`, `sw_vers` and `sysctl -n machdep.cpu.brand_string hw.memsize` identified Node 24.24.0, npm 11.21.3, macOS 27.2 build 26B131, arm64 Apple M6 and 32 GiB RAM on one host.

| Evidence | Command | Outcome |
| --- | --- | --- |
| MEASURED | `npm ci`, `npm run typecheck` | Locked install and strict typecheck passed on Node 24.24.0. |
| MEASURED | `npm test` | 22 tests passed across 3 files. Eight fast-check properties ran 1,000 scenarios each with seed `50900`. The properties covered illegal actions, idempotency, full replay, checkpoint recovery, exact inventory, stale envelopes, differential ordinary draws, and differential recycled draws. The final suite recorded no failing baseline seed. An intermediate run failed two unit checks during a local identifier rename and passed after the rename was completed. |
| MEASURED | `npm run test:mutation` | Replacing the event redaction guard with the raw card made the ordinary-draw differential assertion fail. The recorded failing seed was `50900` with shrink path `0:0`. The mutation runner restored the original source and exited successfully after observing the expected failure. |
| MEASURED | `npm run browser:install`, `npm run test:browsers` | Playwright 1.66.1 ran the same fixture once per engine. Node, Chromium 161.0.8219.4, Firefox 162.0.1 and WebKit 27.2 agreed on all six digests. Firefox initially reported “Could not find profile folder”; the verified run starts it with a disposable package-local app-data directory on macOS. |

**MEASURED — Browser fixture sample.** The offline Playwright fixture covered 17 race commits, 72 draw commits, 7 draw viewers, 1 recycle and 1 complete open-dice transcript. It checked replay from genesis, draw recovery from an encoded checkpoint and tail, and client replay for all sampled audiences.

| Evidence | Digest, with shared prefix `r05-json-i1-sha256-v1:` omitted |
| --- | --- |
| MEASURED — Race state | `33e7c665afc3c54900d3749b16eb43d64ee0c0db3ae9d24165b55eac2a9b77d7` |
| MEASURED — Draw state | `39c81771a63fc1ac29bbadeee2634424f7d53e98215f90602ac3d977b9aaef68` |
| MEASURED — Authority trace | `e5f380e5d2495fffcc3ffff93029e11bd6aa7b0a2d0c0a3965d15c3d9051e5da` |
| MEASURED — Viewer trace | `2fd7edc59f3d30c8772c2523c5288404d0b6ffa610b1de249382aaf03dd1fb7d` |
| MEASURED — Viewer end states | `613ef6786cb27c47da323172b232124cdcc19755447167ae46e9c06b22f09cf6` |
| MEASURED — Open dice transcript | `9c7ce685130d43c1e54e6d061c6bc6966efbbd3a088d8bcdf73788854ec9e71f` |

**SOURCED — Firefox setup.** The Playwright issue and Mozilla's startup investigation describe the macOS app-data lookup and the corresponding headless launch error. Accessed 2026-12-28. [Playwright issue 42768](https://github.com/microsoft/playwright/issues/42768), [Mozilla bug 2062988](https://bugzilla.mozilla.org/show_bug.cgi?id=2062988).

## Performance and size

**MEASURED — Timing method.** `npm run bench` ran once on the environment above. Each timing uses nine batches after one discarded warm-up batch. Commit rates include match initialization, authority validation, request and state hashes, and receipt recording. They exclude view fan-out, network and disk I/O. The hash sample includes canonical serialization and SHA-256 of the six-player draw state at revision 72.

| Evidence | Timed operations | Median ns/op | Batch range ns/op | Operations/s from median |
| --- | ---: | ---: | ---: | ---: |
| MEASURED — Race commits | 61,200 | 14,082 | 12,256–15,634 | 71,011 |
| MEASURED — Draw commits | 259,200 | 21,116 | 20,707–22,304 | 47,357 |
| MEASURED — Draw state hash | 180,000 | 13,269 | 12,332–14,369 | 75,366 |

**MEASURED — Byte method.** The same command serialized the fixture as canonical UTF-8. Wire samples use a §4.3-style outer envelope with fixture identifiers. The maximum of 276 B across 89 proposal frames was below the plan's 4 KiB action target. The snapshots and private records are listed separately for budget planning. The reported median is the upper middle sample for even counts.

| Evidence | Sample count | Min B | Median B | Max B |
| --- | ---: | ---: | ---: | ---: |
| MEASURED — Proposal envelopes | 89 | 262 | 266 | 276 |
| MEASURED — Race projected commit envelopes | 17 | 374 | 374 | 378 |
| MEASURED — Draw projected commit envelopes | 504 | 383 | 395 | 402 |
| MEASURED — Race viewer snapshot envelopes | 2 | 426 | 430 | 430 |
| MEASURED — Draw viewer snapshot envelopes | 511 | 513 | 525 | 567 |
| MEASURED — Private authority log entries | 89 | 374 | 384 | 444 |

**MEASURED — Checkpoints and bundle.** The final race and draw authority checkpoints measured 2,976 B and 11,495 B respectively, one sample per game including receipts. The single minified ES2024 browser core bundle from `src/index.ts` measured 12,214 B raw and 4,818 B with gzip level 9. Its inputs include the canonical codec, authority, view replay and SHA-256 dependency. The benchmark omits game modules, the open dice module and tool dependencies from that bundle.

## Limits and Phase 1 P-02

- **ASSUMED — Wire boundary.** Introduce versioned schemas over raw decoded frames and role-specific send APIs. Bind authenticated identity before constructing actions or viewers. Negotiate limits from actual transport measurements and set separate checkpoint and recovery budgets.
- **ASSUMED — Recovery boundary.** Persist a commit entry and its receipt atomically. Establish an explicit retry window or stable client sequence watermark before compacting receipts. The PoC keeps match-long receipts, so repeated game-log compaction alone cannot bound authoritative checkpoint growth.
- **ASSUMED — Trust boundary.** Carry only the view digest in hidden-game wire frames. Document visible counts, public plays and recycle announcements as approved leakage, and extend differential tests to wire schemas, storage, exports and observable rejection behavior. Adopt a CSPRNG-backed trusted dealer for hidden shuffles. Keep commit–reveal optional for open games and settle the abort policy separately.
- **BLOCKED — Release and production evidence.** This work used one local macOS host and headless browser builds. Real Android Chrome and iOS Safari, durable concurrent failover, transport authentication, production timing and end-to-end privacy outside the pure runtime were unavailable in this scoped PoC. Independent review is pending.
