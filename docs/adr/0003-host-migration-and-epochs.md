# ADR-0003: Host migration and epochs

Status: Proposed. Date: 2026-12-28. Owner: R-04. Depends on ADR-0002 (signed actions).

## Context

The plan relies on an atomic lease in the room's Durable Object (DO) to prevent split-brain. That is not enough. The game runs
over P2P, so a host without signaling never hears that its lease moved and can keep playing with anyone still connected.
Safety must therefore hold without the old host's cooperation and without clocks.

## Decision

Two mechanisms together: the DO decides **who** may be authority, and a quorum of player ACKs decides **what** is committed.

### Definitions

- `M_e`: member seats of epoch `e`; spectators never count. `n = |M_e|`. `q(n) = floor(n/2) + 1`.
- `promise_s`: highest epoch seat `s` has joined, stored in IndexedDB before `s` replies.
- Log entry: `{matchId, epoch, revision, actionId, event, prevHash, stateHash}` plus signatures (ADR-0002).
- **Stable**: an entry is stable when `q(n)` seats of `M_e` signed an ACK for it in epoch `e`.
- **Gate**: the authority proposes revision `r+1` only when `r` is stable. Clients show an unstable move as pending.
- `GRANT{roomId, matchId, epoch, holder, members, prevEpoch}` is signed by the DO, so any peer can relay it.

### Algorithm

1. **Suspect.** A guest loses the host's DataChannel, or gets no heartbeat for 10 s, and ICE restart fails. It sends
   `SUSPECT{epoch, headEpoch, headRevision, headHash}` to the DO. Losing only signaling is never a reason to suspect.
2. **Grant.** In one storage transaction the DO checks all of the following, then writes epoch `e+1`:
   - the request names the current epoch, otherwise it returns the current GRANT (`STALE_EPOCH`)
   - the game is open-information and `|M_e| >= 3`
   - at least `n - q(n) + 1` seats other than the holder suspect it, or the holder asked to transfer
   - holder = the suspecting seat with the highest claimed head, tie broken by lowest seat number
3. **Join.** A seat that sees a valid higher GRANT raises `promise`, stops ACKing older epochs, relays the GRANT to every
   open peer including the old host, and sends its log to the new holder.
4. **Open.** The holder waits for `need(e)` joined seats, itself included:
   `need(e) = max(q(|M_e|), max over i of (|M_i| - q(|M_i|) + 1))`, where `i` runs from the last epoch whose OPEN entry
   is known to be stable up to `e-1`. The DO grants only if `|M_e| >= need(e)`.
5. **Base.** It verifies all logs and takes the one with the highest `(epoch of last entry, revision)`. It appends an
   `OPEN{e}` entry. Play resumes when OPEN is stable. The holder then reports that to the DO.
6. **Failure.** No stable OPEN within 15 s: the DO accepts claims for the next epoch. After 3 migrations, end the match.
7. **Membership.** Any kick or expired seat is a new epoch with a smaller `M`, even when the holder stays the same.

Room owner (kick, lock) and match authority are separate roles. A returning old host rejoins as a normal seat.

### Invariants (test ids in the report)

| Id | Invariant |
|---|---|
| I1 | For each `(matchId, epoch)` at most one holder is ever granted, and granted epochs strictly increase |
| I2 | `promise_s` never decreases, and `s` never ACKs an entry with `epoch < promise_s` |
| I3 | Accepted entries form one hash chain and each revision is the previous one plus 1 |
| I4 | For any two stable logs, one is a prefix of the other |
| I5 | An `actionId` changes state at most once |
| I6 | Every player action in the log carries a valid signature of the acting seat |
| I7 | In a hidden-information match the holder never changes |
| I8 | A match has at most one result. It counts when its entry is stable, or when signed moves alone prove the end |
| I9 | An authority has at most one unstable commit after its last stable entry |
| I10 | Once epoch `f` is open, an entry of `e < f` can become stable only if the base of `f` contains it |
| I11 | A dice index has at most one opened result in the final chain, and a stable result is never replaced |
| I12 | An authority without ACK quorum for 10 s is SUSPENDED: no proposals, no result, UI shows "paused" |

### How the old authority learns it must stop

Case: P2P still works, signaling is lost for the old host, and the DO granted `e+1` to somebody else.

1. Any seat that joined `e+1` answers its next message with `STALE_EPOCH` and the signed GRANT. It steps down at once.
   The signature matters: without it any guest could fake a deposition.
2. If nobody tells it, seats in `e+1` no longer ACK. Its next commit cannot become stable (I9, I10), then I12 suspends it.
3. After waking from background it checks elapsed time before sending. Safety does not depend on that timer.

At most one pending move is ever rolled back.

### Other cases

| Case | Behaviour |
|---|---|
| DO unreachable for all, host P2P has quorum | Play continues in the same epoch |
| DO unreachable and host lost | Pause. Nobody elects itself. End as "no result" after the return window |
| Host sees one of three guests | It has 2 of 4, quorum is 3, so it pauses. The other two win a grant and wait for a third seat or expiry |
| Simultaneous claims | The DO runs them one after another. The second gets the current GRANT |
| False suspicion by enough guests | The host is replaced. In open games the new holder gains no power to forge moves |
| Seat lost its local storage | It may rejoin but does not count towards `need` until it has ACKed a stable entry again |
| Hidden information (color-cards) | No migration. 120 s pause for the same dealer, then end |

### Two players

No majority exists and a match cannot continue with one player. So there is **no migration with two players**: pause 120 s,
then "abandoned by X". On reconnect nobody is believed because of rank. Clients compare signed logs:

1. One log extends the other and all entries verify: the longer one wins.
2. A seat signed two different actions at the same revision: the one carrying the opponent's ACK wins. With no ACK, or two,
   return to the common ancestor and that seat moves again. Both users are told.
3. Nothing provable, for example chess clock values: use the last value both signed.
4. A player rejects the verified result: the match ends as "no result".

## Evidence

MEASURED, model only: 1,200,000 random runs with 2 to 6 seats and 200 steps showed no violation of I4, I9 or I10. Four
deliberately broken variants were all caught. The model covers crashes, delay and partition with honest clients. It does
not cover lying clients, the DO platform or real networks. Code and commands are in the report's appendix.

## Consequences

- Among MVP games only race-board with 3 or 4 seats uses migration. Build pause and resume first, migration last in P-04.
- Each move costs one ACK round trip to the slowest seat needed for quorum. Acceptable for turn-based games.
- The Worker needs a signing key (secret). Clients ship the public key and a key id for rotation.

## Alternatives rejected

- Time-based lease alone: depends on clocks and on a suspended phone tab honouring it.
- Players electing a host without the DO: allows two groups to continue separately.
- Host always right on reconnect: lets the host rewrite the match.
