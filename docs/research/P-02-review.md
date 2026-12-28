# P-02: independent review of SDK, engine and signed protocol

2026-12-28. Reviewed commit `d83dd19`. Reviewer did not write the package. No production code was changed.

> **Resolution, same day.** All findings are accepted. H1 to H5, M1, M3 to M9 and L1 to L4 are fixed in the package. M2 is an ordering rule for the room service (ADR-0003 step 1, P-03 acceptance). The review tests now state the wanted behaviour as plain tests, so `REVIEW_RAW` below is history. The text below describes `d83dd19`.
>
> **Second review, of the fixes (`3565d68`).** No split history and no lost move. Three holes in liveness or fairness (a contributor could try again after seeing the dice secret, the proof of an open epoch was forgotten, a blink cancelled the removal permission) and six smaller points; all are fixed and tested, except the dice order, which is a rule for the game runtime (P-06). Its campaign replaced the first liveness test.

**Verdict: ACCEPT WITH CHANGES.** No way was found to give two honest seats different committed histories or to lose a committed move. H1 to H5 should be fixed before P-03, P-04 and the hidden-information games build on this contract: H1 to H4 end or block matches in which everybody is honest, and H5 publishes hidden cards.

Labels: MEASURED means run here (macOS arm64, Node 24.24.0, vitest 5.1.2). REASONED means read from the code, not run; treat it as ASSUMED.

Proofs are in `packages/test-fixtures/src/review-*.test.ts`. Each `defect(...)` states the wanted behaviour and is expected to fail, so the suite is green now and turns red when a defect is fixed; then turn it into a plain `test`. To see the 17 raw failures:

```
REVIEW_RAW=1 corepack pnpm vitest run packages/test-fixtures/src/review-
```

## HIGH

### H1. Two short absences end the match at once
`packages/protocol/src/epoch.ts:646-652`. MEASURED.
- **Trigger:** in an ordinary pause, a second `pause` for another seat gives `second-loss`, which is final. When a host's own network blinks, it sees every guest leave, so any match with 3 or more seats dies although all return seconds later. One malicious guest can also wait for an honest drop and disconnect for a moment.
- **ADR-0003** ends a match for a second loss *during recovery*. In an ordinary pause it allows 120 s to return, also for the dealer of a hidden game.
- **Fix:** keep a set of absent seats. Resume when it is empty. Allow removal only when it has exactly one member. Use `second-loss` only after a local consent or a GRANT.

### H2. The seat being removed can end the recovery
`epoch.ts:648-652`. MEASURED.
- **Trigger:** in phase `recovering`, any `pause` ends the match, also for the seat that is already being removed. That seat may reconnect to watch and drop again, or the adapter may repeat the event after a reload.
- **Fix:** ignore `pause` when `event.absent === state.absent`.

### H3. A stored but unsigned host draft blocks recovery
`epoch.ts:691`, `epoch.ts:728`, `epoch.ts:484-486`. MEASURED, all seats honest.
- **Trigger:** the host stores a draft and reloads before signing. A guest leaves and the host consents. CONSENT names the draft as its tip, but `signingIntents` now returns only CONSENT, so the ENTRY signature is never released. No seat, not even the host, can pass `pending()`. Recovery stalls until "no result".
- **Fix:** while `consent` is set and `localVote.authorityDraft` is true, release that same ENTRY together with CONSENT. It is the entry the consent already names, so J2 holds. State this exception in ADR-0003 and in the harness check "J2 signed after consent".

### H4. The durable state forgets the proof of what it committed
`epoch.ts:341-348` (`follow` clears `localVote` and `votes`), `epoch.ts:717-739`. MEASURED.
- **Trigger:** the host stores the commit of revision r and reloads before sending the certificate. It no longer releases its VOTE for r, and `EpochState` holds no certificate. Guests stay at r-1 for good. If r was the final move, the host shows a winner and nobody else can ever prove it.
- **Also:** after a reload the host cannot build `prior` for its next PROPOSAL, because `correctPrior` needs the certificate of `head`. BASE_CERTIFICATE has the same gap: only its hash is kept.
- **Related, REASONED:** `LocalVote` holds the ENTRY body but not the event and facts behind its `event` digest. If the adapter does not save them in the same write, a reloaded host must re-sign an entry it can no longer explain.
- **Fix:** keep `headProof` (VOTE or BASE certificate) in `EpochState`, written in the same store as the commit, and expose it for SYNC. Document that the private engine entry belongs in the same transaction as the draft.

### H5. ENTRY hashes reveal hidden information
`packages/protocol/src/schema.ts:120-121`, `packages/protocol/src/signatures.ts:368`. MEASURED for the constructions below.
- **`event`:** every guest receives and signs this digest, but nothing defines it and there is no salt. As a plain hash of the event, 18 guesses give an opponent's drawn card. A 108-card deck is no obstacle either.
- **`entryHash` of the engine is not a safe substitute.** It covers the full state, so it resists early in a match. Once at most 6 cards are unknown, at most 720 guesses gave the opponent's hand, assuming the previous entry hash was published the same way.
- **`input`:** here the code does define the value, a plain hash of the ACTION body. Hidden games may omit the ACTION from a PROPOSAL, but the digest gives back a small private payload (162 guesses in the test).
- **Fix:** for `information: 'hidden'`, define `event` and `input` as salted commitments, `hash(domain, [salt, value])`, with a fresh 32-byte secret salt per entry and field that never leaves its owner. For ACTION, put the salt inside the signed body. Put this in one shared function, so that no game picks its own digest, and add a brute-force test for every hidden game.

## MEDIUM

### M1. A removed host can still end the match
`epoch.ts:231-239`, `epoch.ts:604-637`. MEASURED.
- **Trigger:** after a successful change of members, the old host signs a second entry for a revision of its closed epoch. Every remaining seat goes to `clash`.
- ADR-0003 step 5 read literally allows this, but "any one seat can stop a match" was accepted for members, not for a seat that is out.
- **Fix:** once a later base is open, record such evidence but do not end the match. History up to the base is already fixed by the signatures of all remaining seats. Clarify the ADR.

### M2. A return and a consent that cross leave one seat stuck
`epoch.ts:664-669`. MEASURED, all seats honest.
- **Trigger:** seat 1 stores its consent while the room service has already recorded the return. The consent is refused there, but seat 1 has promised to sign nothing more in this epoch. The others resume, seat 1 never votes, and the match times out.
- **Fix:** let the room service close the way back first, and send `removal-window` only after that durable decision. Seats then sign CONSENT without a race. This is a requirement for P-03 and a clarification of ADR-0003 step 1.

### M3. A guest's move can be proposed without the guest's signature
`epoch.ts:300-302`, `epoch.ts:575-580`. MEASURED for the reducer.
- **Trigger:** open game: `action: null, input: null`. Hidden game: `action: null` with an invented `input`. Recovery: a bare ENTRY carries no action at all. With `gameChecked: true` the reducer votes in the first two cases. ENTRY names no acting player, so neither the reducer nor a reader of the log can tell that a signature is missing.
- ADR-0002 section 1 says the host cannot invent another player's move. That now rests on an undocumented duty of each adapter.
- **Fix:** add `actor: seat | null` to ENTRY. Require a matching signed ACTION when it is not null, in hidden games too (see H5 for the salt). Use PROPOSAL evidence, not a bare ENTRY, in recovery.

### M4. Durable state grows with every move and is rewritten on every step
`epoch.ts:248-253`, `epoch.ts:343`. MEASURED: 14 KB after 10 moves, 83 KB after 60 moves (3 seats, JSON).
- `history` and `seen` both keep every full entry. Each move stores the whole state several times, so total writes grow with the square of the match length. `votes` is bounded.
- **Fix:** keep the log append-only outside the compare-and-swap record. Prune `seen` to the pending revision and one entry hash per committed revision, which is enough to detect a clash.

### M5. The authority gets a new roll after it can compute the old one
`packages/protocol/src/game-commitments.ts:69-93`. MEASURED.
- **Trigger:** the authority has the nonce, knows the result and does not open. If any *guest* then leaves, `retryDice` drops the commitment although the authority and the contributor both stayed.
- ADR-0002 section 3 grants a new attempt because the *authority* left.
- **Fix:** if authority and contributor both remain, keep commitment and nonce across the epoch and accept only the reveal of the same secret. Otherwise start a new attempt as now.

### M6. A four-seat proposal does not fit a relay broadcast
`packages/protocol/src/relay.ts:11-19`, `schema.ts:69-71`. MEASURED: 2,022 bytes with a trivial action, limit 1,333 for three guests. With three seats it is 1,874 of 2,015, which leaves about 140 bytes for a larger action.
- Every host move then needs three unicast frames instead of one, which breaks the message count behind the quota model.
- **Fix:** send `prior` separately or as votes already delivered, or use binary signatures and digests on the wire. Then update `experiments/r06-cost/model.mjs`.

### M7. A draw cannot be expressed
`schema.ts:79`, `packages/game-sdk/src/index.ts` (`GameResult`). MEASURED.
- `result` is `null` (still running) or one winner. Chess and checkers are in the MVP and can be drawn.
- **Fix:** use, for example, `{ winners: seat[] }`, with an empty list for a draw, before the wire version is frozen.

### M8. START of an earlier match in the same room is accepted
`signatures.ts:126-132`, `signatures.ts:196-232`. MEASURED.
- **Trigger:** a client that reloads during a rematch has no pinned START yet. `RoomTrust` has only room and room key, so an old START_CERTIFICATE authenticates. `startEpoch` on it gives a fresh state for a match in which this seat has already signed.
- **Fix:** add the expected match id and roster hash from the room service to `RoomTrust`, and compare both.

### M9. The model test is honest but shallow, and has blind spots
`packages/test-fixtures/src/epoch-campaign.test-helper.ts`, `epoch-harness.test-helper.ts`. MEASURED.
- In the three open campaigns (3,000 seeds), the longest honest log had 0 or 1 move in 2,873 runs, 2 in 122 and 3 in 5. **No run reached epoch 3**, so repeated member loss was never tested.
- The epoch and signature tests stay green when `commit` accepts an incomplete vote certificate, or `open` an incomplete base certificate. That is the central rule of ADR-0003. The code is right; the tests would not notice a regression.
- Never exercised: a single VOTE delivered, `clash-evidence`, `gameChecked: false`, a proposal with an ACTION or a wrong `prior`, a rival GRANT, invented tips. `stop` is missing from the campaign.
- `Model` keeps every signature forever, which hides H4. Nothing checks that honest seats ever finish a recovery, which hides H1 to H3.
- `Model.commits` (`epoch-harness.test-helper.ts:286-292`) treats an epoch without members as fully signed. It is harmless today, but gives false alarms with a stronger adversary.
- **Fix:** adopt the review campaign and the "sound" tests, store only what `EpochState` stores, and add a fair phase at the end in which honest seats must reach the new epoch.

## LOW

- **L1.** `epoch.ts:389-394`. A removed seat that timed out ignores the GRANT, so it never learns a result proven by the base. MEASURED. Fix: let an ended seat record GRANT and base without signing.
- **L2.** `signatures.ts:115-123`, `epoch.ts:55-60`. `{ ...verified, message: other }` is a valid `Verified` for the compiler, and the same holds for a draft with another body. MEASURED for `Verified`. Fix: a class with a private field, or a `WeakSet` checked in `transitionEpoch`.
- **L3.** `signatures.ts:103`. The durable-outbox rule leaves out DICE_COMMIT, DICE_NONCE and FLEET_COMMIT. An honest seat that reloads can lose its secret or sign a second nonce, and the match stalls. REASONED. Fix: name them in the rule and store secret and nonce before sending.
- **L4.** `packages/test-fixtures/src/conformance.ts`. The kit offered to game authors has no secrecy check, so a module that leaks through `projectEvent` passes. REASONED. Fix: accept two traces that differ only in hidden facts and require equal output for the other viewers.

## Checked and found sound

- **Safety, MEASURED.** A new, more hostile campaign (invented tips and entries, single votes, clash evidence, unchecked entries, random stops) ran seeds 10,000 to 12,499: 0 violations of J1 to J4 and J7, 905 runs with at least 3 moves, 1,213 with a second epoch, 465 with a third. An earlier version with 3,000 runs was also clean. No clash blamed an honest seat and no `store-lost` appeared without a lost store. With the two guards that protect the longest tip removed, both campaigns report J4, so they can see that fault. The committed test runs 400 seeds in about 7 s.
- **False `clash` or `store-lost`.** Only two signatures of the authority of that epoch cause `clash`; only a consent signed by the seat itself can lead to `store-lost`. No guest message does either.
- **One malicious guest in recovery.** An invented consent tip stalls recovery like a refusal, which ADR-0003 accepts. It never moves the base.
- **Signatures.** Kind, room, START, epoch, seat and content are bound. Signing and hashing use separate domains. Ids do not depend on the random ECDSA signature. Order, duplicates and foreign seats are refused.
- **Parsing.** Size, depth, node and field limits apply before signature work. Non-canonical input, duplicate keys and unsafe keys are refused.
- **Dice and fleet.** Rejection sampling has no modulo bias. Roll, attempt and commitment are bound. Retired values are refused. A fleet opening binds START, seat, salt and layout.
- **Engine.** Action ids survive epoch change and resume. Races between `prepare`, `applyCertified` and `openEpoch` are caught by the head check. View hashes cover only the viewer's own projection. Checkpoint hashes detect damage, not forgery, so checkpoints must stay local.
- **Tests.** Every `fc.assert` is awaited. fast-check 5.0.1 returns a promise for synchronous properties too.
- **Gates.** `pnpm check` passes. All 104 original tests pass. The browser vectors pass in Chromium and WebKit.

## Not checked

- BLOCKED: browser vectors in Firefox. The browser did not start on this machine.
- BLOCKED: real devices, IndexedDB durability, several tabs, the room service and the relay. They do not exist in this package.
- Not covered: two colluding seats, a dishonest room service (trusted by ADR-0002), timing side channels, CPU cost of signature floods on phones.
