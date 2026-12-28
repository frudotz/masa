# ADR-0003: Commit rule and host migration

Status: Proposed, revision 2. Date: 2026-12-28. Revision 1 (majority quorum) was **rejected** in review: one cheating host could commit two histories by showing different moves to two guests [E1], and an open could stack on an unstable move [E2].

## Decision
Every seat must sign. Safety then needs one honest seat, no majority arithmetic and no clocks.

### Normal play
1. The authority proposes revision `r+1` only when `r` is committed. The proposal includes the certificate for `r`.
2. A seat checks rules and signature, **stores its vote durably, then sends it**. It votes once per epoch and revision.
3. An entry is **committed** when all member seats have signed it. Until then the UI shows it as pending.
4. A result counts only when it follows from a committed entry [E5]. No separate GAME_OVER vote.

### A seat leaves (host or guest), open-information games with 3 or more seats
1. Pause at once. The seat has 120 s to return to the same epoch. After 30 s the others may choose "continue without X".
2. All remaining seats must consent. **Consent is a durable promise to sign nothing more in the old epoch.** Each seat consents once per epoch.
3. The DO checks in one transaction: current epoch, all remaining seats consented, at least 2 remain, the previous epoch was opened. It signs `GRANT{epoch+1, members, authority}`. The authority stays if present, otherwise the lowest remaining seat takes over.
4. Remaining seats exchange their signed tips and take the longest. A pending move that anyone voted for is kept, because it may have been committed.
5. **Two different signed proposals for one revision prove a cheating host. The match ends, nothing is rolled back.**
6. All remaining seats sign the chosen base for the new epoch. This is a recovery step, not a game move. Play resumes only when all signatures exist. The evidence goes to the DO.
7. The removed seat may watch but not vote in this match. Its turns are skipped as the game's rules define.

If anything fails, for example a second loss during recovery, a lost vote store or no agreement in 30 s: controlled end, "no result".

### No migration
- Two seats: 120 s pause, then "abandoned". On reconnect both exchange signed tips; the longest is kept, and the same clash rule applies. Unprovable values such as chess clocks fall back to the last entry both signed.
- Hidden-information games: the same dealer must return within 120 s, otherwise the match ends.
- Signaling lost while P2P works: play continues. Signaling and host both lost: pause, nobody elects themselves.

### Why the old host cannot continue
It needs the vote of seats that have promised not to give it. No message has to reach it.

## Invariants for tests
J1 one authority per epoch, epochs only grow. J2 a seat never signs two entries for one epoch and revision, nor anything in an epoch it left. J3 any two committed logs seen by honest seats: one is a prefix of the other. J4 a change of members never loses a committed move. J5 an action id takes effect once. J6 a hidden-information match never changes dealer. J7 at most one result, from the committed log.

## Evidence
MEASURED, model only: `python3 experiments/r04-epoch/unanimous_model.py full 100000 <1..4>`: 400,000 random runs with 3 to 5 seats, message delay and at most one deviating seat, host or guest: 0 violations of J3 and J4. Six broken variants were all caught (majority votes, no freeze, trusting a claim of "I did not vote", lost votes, no gate, continuing after a clash). The last rule was added because this model broke the first draft. Not covered: liveness, two colluding seats, real browsers, the DO platform.

## Price
The slowest seat sets the pace, and any one seat can stop a match. Accepted for private rooms. A match may lose its result after a second failure. In the MVP only race-board with 3 or 4 seats needs a change of members; build pause and resume first, this last.
