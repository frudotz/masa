# ADR-0003: Commit rule and host migration

Status: Proposed, revision 4 (P-02 review). Date: 2026-12-28. Revision 1 (majority quorum) was **rejected** in review: one cheating host could commit two histories by showing different moves to two guests [E1], and an open could stack on an unstable move [E2].

## Decision
Every seat must sign. Safety then needs one honest seat, no majority arithmetic and no clocks.

### Normal play
1. The authority proposes revision `r+1` only when `r` is committed. A seat votes only if its own proven head is `r`, so the proposal does not repeat that proof. Every seat stores the proof of its head together with the commit and sends it to a seat that lags.
2. A seat checks rules and signature, **stores its vote durably, then sends it**. It votes once per epoch and revision.
3. An entry is **committed** when all member seats have signed it. Until then the UI shows it as pending.
4. A result counts only when it follows from a committed entry [E5]. A proven result is never undone by a removal, clash or timeout; a seat that has not seen the certificate shows its state as provisional [N2]. No separate GAME_OVER vote.

### A seat leaves with 3 or more members (open games or a hidden-game guest)
1. Pause at once. For the first 30 s only a return is possible. Then the others may choose "continue without X". Each remaining seat sends this request unsigned. When **all** of them have asked, so that no single seat can lock another one out, the DO **durably closes that seat's way back**, and only after that allows consent; a separate 30 s limit for agreement starts. The other order can leave a seat that has promised to stop in a match that goes on. With neither a return nor full agreement, the match ends at 120 s [N3]. Several seats may be away at once. The permission names one seat and stays valid when others blink, but nobody consents until that seat is the only one away.
2. All remaining seats must consent. **Consent is a durable promise to sign nothing more in the old epoch.** Each seat consents once per epoch. One exception: an authority that stored a draft and restarted before signing it releases that same ENTRY with its consent, because the consent names it as its tip.
3. The DO checks in one transaction: current epoch, all remaining seats consented, at least 2 remain, the previous epoch was opened, proven by the signatures of all its members on one GRANT and one base (START for the first epoch) [N1]. It signs `GRANT{epoch+1, members, authority}`. The authority stays if present, only in open games may the lowest remaining seat replace a lost authority.
4. Remaining seats exchange their signed tips and take the longest. A pending move that anyone voted for is kept, because it may have been committed. The previous base is the minimum tip.
5. **Two different entry hashes signed by one authority for the same START, epoch and revision prove a cheating host [N4]. The match ends, nothing is rolled back.** For a signer that is already out, or whose removal a seat has sealed with its own BASE signature, that seat only records the proof.
6. Each remaining seat checks the evidence, **stores the base, then signs it**, one base per GRANT [N1]. The full signature set also commits a pending move inside the base. This is a recovery step, not a game move. Play resumes only when all signatures exist. The evidence goes to the DO; every seat also keeps the certificate of the current epoch, so the DO can still get it before the next removal.
7. The removed seat may watch but not vote in this match. Every log row is stored with its certificate, so it can catch up from one member's log and the GRANTs and older BASE certificates that the DO keeps. Its turns are skipped as the game's rules define.

If anything fails, for example a second seat that does not return within the limit, a lost vote store or no agreement in time: controlled end, "no result".

### No migration
- Two seats: 120 s pause, no early choice, then "abandoned". On reconnect both exchange signed tips; the longest is kept, and the same clash rule applies. Unprovable values such as chess clocks fall back to the last entry both signed.
- Hidden-information games: guests can be removed as above. The same dealer must return within 120 s, otherwise the match ends.
- Signaling lost while P2P works: play continues. Signaling and host both lost: pause, nobody elects themselves.

### Why the old host cannot continue
It needs votes that remaining seats have promised not to give. An old certificate may still complete late, but only for a move that every later base already contains. No message has to reach the old host.

## Invariants for tests
J1 one authority per epoch, epochs only grow. J2 a seat never signs two entries for one epoch and revision, nor anything in an epoch it left. J3 any two committed logs seen by honest seats: one is a prefix of the other. J4 a change of members never loses a committed move. J5 an action id takes effect once. J6 a hidden-information match never changes dealer. J7 at most one result, from the committed log.

## Evidence
MEASURED, model only: `python3 experiments/r04-epoch/unanimous_model.py full 100000 <1..4>`: 400,000 random runs with 3 to 5 seats, message delay and at most one deviating seat, host or guest: 0 violations of J3 and J4, including certificates that complete late and a deviating seat that tells each peer something else. Seven broken variants were all caught (majority votes, no freeze, trusting a claim of "I did not vote", lost votes, no gate, continuing after a clash, forgetting the base). The last rule was added because this model broke the first draft. Not covered there: J1, J2, J5 to J7, competing GRANTs, liveness.

MEASURED on the product reducer (`packages/test-fixtures`, Node 24, Vitest): two random campaigns with at most one deviating seat check J1 to J4, J6 and J7; a third with honest seats, lost events and restarts requires every match to get through all losses down to two seats and commit again, using only what seats kept in durable state. Its sizes and seeds are in the tests. Eight planted faults in the reducer (lost draft, stale head or opening proof, dropped votes and actions, forgotten permission, wrong row proof) each make it fail.

Still not covered: two colluding seats, real browsers with real storage, the DO platform.

## Price
The slowest seat sets the pace, and any one seat can stop a match. Accepted for private rooms. A match may lose its result after a second failure. In the MVP only race-board with 3 or 4 seats needs a change of members; build pause and resume first, this last.
