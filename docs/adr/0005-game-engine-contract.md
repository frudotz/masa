# ADR-0005: Game engine contract

Status: Proposed. Date: 2026-12-28. Evidence: R-05. Replaces the sketch in master plan section 5.1.

## Decision
- **Action is not event.** A player sends an intent. The authority validates it, adds facts such as dice, cards and time, and commits an event. Reducers take events only.
- `GameModule` has `manifest`, `create`, `hasPlayer`, `validate`, `decide`, `reduce`, `project`, `projectEvent`, `reduceView`, `result`.
- **Events are projected per viewer too.** Projecting only the state, as in the plan, would let a "card drawn" event show the card to opponents.
- Full state and view have incompatible types. A spectator is an explicit viewer.
- One shared canonical codec replaces per-game serializers: integers only, sorted keys, versioned and domain-separated SHA-256.
- Hidden-information clients receive only the hash of their own view. The hash of the full state never leaves the authority.
- `(actor, actionId)` is idempotent. The same id with different content is an error.
- A result is `{ winners }`, a list of player ids: a draw names every player who shares it, and an empty list means nobody won. The signed entry carries the same as ascending seats.
- Every game with hidden information runs `gameSecrecy` with twin traces that differ only in what a viewer must not learn.
- Core packages import no DOM, network, clock or `Math.random`.

## Evidence
22 tests, eight properties with 1,000 runs each, a planted card leak caught by the non-interference test, identical hashes in Node, Chromium, Firefox and WebKit, all re-run by the orchestrator. Core 4.8 KiB gzip; largest action 276 B against a 4 KiB target; about 47,000 commits per second on an Apple M6, without network or fan-out.

## Open for P-02
Receipts grow for the whole match, so they need a retry window or a sequence watermark. Runtime schemas for wire data. How signatures from ADR-0002 attach to a commit.
