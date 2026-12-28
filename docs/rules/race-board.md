# Crossroads race (working name "Kavşak"), version 1

Module: `games/race-board`, for 2 to 4 players. Our own design: the map, the shared die and the
collision rule were made for this project. The name is provisional. All facts below about length,
balance and the bot are MEASURED with bots or random players, never with people.

## In one minute

Bring your three pawns from S to F along one-way streets. On your turn, roll a die. Move one pawn
with **either** your die **or** the die lying on the table. The die you leave is on the table for
the next player. Land on a rival on an open cell and it goes back to where that street begins.
Round cells and pockets are safe. F needs an exact number.

## Board

53 cells and 56 one-way links, the same for every seat: `cells`, `edges`, `safeCells`, `start` and
`finish` in `games/race-board/src/board.ts`. Each cell carries a name, its kind, the next cells, the
junction its street begins at, and a place on a 17 by 9 drawing grid.

```text
              o - J1- o - o - o - P - o - o - o - J3- o - o
            /     |               E             /           \  L
          o       o                           o               P
     A  /           \                       /                   \
      o               o                   o                       o
    /                   \  C            /H                        |
  o                       o           o                           o
  |                         \       /                             |
  S                           o - X - o                           F
  |                             /       \                         |
  o                           o           o  K                    o
  |                        D/               \                   /
  o                       o                   o               o
    \B                  /                       \           /  M
      P               o                           o       o
        \           /             G               |     /
          o - o - J2- o - o - o - P - o - o - o - J4- o

  S start   F finish   J1 J2 X J3 J4 junctions   P pocket   o open cell   letters: street names
```

The drawing follows the grid data. All streets lead from S towards F.

| Street | From–to | Cells between | Pocket | Steps |
| --- | --- | --- | --- | --- |
| A | S–J1 | 4 | – | 5 |
| B | S–J2 | 5 | B3 | 6 |
| C | J1–X | 4 | – | 5 |
| D | J2–X | 3 | – | 4 |
| E | J1–J3 | 7 | E4 | 8 |
| G | J2–J4 | 7 | G4 | 8 |
| H | X–J3 | 3 | – | 4 |
| K | X–J4 | 4 | – | 5 |
| L | J3–F | 5 | L3 | 6 |
| M | J4–F | 4 | – | 5 |

Cells are numbered from the start of their street: A1 follows S. The way through X is 20 steps from
S to F and has a safe stop halfway. A bypass (E or G) is 19 steps, but a pawn hit there can lose up
to seven steps.

## Rules as implemented

- Each seat starts with three pawns on S. The table die starts at 3. The first seat in the room
  config begins; turns go in seat order.
- A turn is a roll and then a move. The move uses the rolled die or the table die, for one pawn, for
  the full value. The other die is the table die for the next seat.
- At a fork (S, J1, J2, X) the player chooses the road, also in the middle of a move. Pawns never go
  back by themselves, and passing over other pawns has no effect.
- **Open cell:** one pawn. A seat may not land on its own pawn. Landing on a rival sends that pawn to
  the junction its street begins at, and the mover scores a hit.
- **Pocket (P):** one pawn, safe. While it is taken nobody can land there, its owner included.
- **Junction, S and F:** any number of pawns of any seats, all safe.
- **Finish limit:** F must be reached with the exact die. A larger die cannot be used by that pawn.
- A player who can move must move. If neither die gives a legal move, the turn passes by itself, and
  the new die replaces the one on the table. The roll entry includes the pass, so it costs no message.

## Endings

- **Finished:** when a seat has all three pawns on F, the round is played to its end, so everybody has
  had the same number of turns. If one seat finished, it wins. If several did, the one with more hits
  wins; with equal hits they share the win.
- **Round limit:** after round 60 the match ends. Compared in this order: pawns on F, fewest steps
  left by the shortest road (all pawns added up), hits. Seats equal in all three share the win.
- **Last player:** the only seat still playing wins at once.
- Resignation is possible at any time, also out of turn.

**Every match ends.** A turn is at most two entries, a roll and a move. Every finished turn moves on
to a later seat or to the next round, and there is no way to take an entry back. With `n` seats there
are at most 60·n turns, `n-1` resignations and `n-2` removals, so at most `120n + (n-1) + (n-2)`
entries: 241, 363 and 485 for 2, 3 and 4 seats. The tests check this bound.

## Dice

One die per turn, so one commitment per turn. The module never makes a random number: `roll` has no
value in it, and the authority passes the result of the commit-and-nonce round (ADR-0002, section 3,
six sides) as the fact of that entry. A missing or wrong fact is refused, and so is a value sent by
the player. A second roll in a turn is illegal, and there is no undo. The table die is public. Choosing
it is a normal move, not a choice of random result.

## Resigning, reconnecting and leaving

- **Reconnect:** nothing changes in the game. The state is open and complete, so a returning seat gets
  the checkpoint and the entries after it. There are no clocks in the module.
- **Resigning:** all pawns of the seat, also those on F, leave the board. Its turns are skipped. It
  cannot win, but it stays a member that signs entries.
- **A seat is removed** (ADR-0003, 3 or 4 seats): `remove-seat` with the certified removal as its
  fact. The effect on the board is the same as resigning, and the seat can do nothing more. Pocket and
  street cells it held become free at once.
  - On its own turn: the turn goes to the next seat, a die it had rolled is dropped, and the table die
    stays. If it was the last seat of the round, the round ends.
  - Out of turn: the running turn and its roll stay.
  - Without a certified removal the action is refused, so no player can throw another one out.
  - At least three members must be present before a removal. With two, ADR-0003 has no removal: the
    room ends the match as abandoned.
- A dice round that was not opened when a seat left is retried as ADR-0002 says. Its result belongs to
  the next `roll` in the log, whoever makes it.

## Test vectors

Worked out by hand from this page; the numbers are used in `games/race-board/src/rules.test.ts`.
"Roll 2, table 5" means the rolled die is 2 and the table die is 5.

| # | Position | Expected |
| --- | --- | --- |
| 1 | Opening, roll 6, table 3 | A3 or B3 with 3; C1, E1 or J2 with 6 |
| 2 | Pawn on J1, roll 2, table 5 | C2 or E2 with 2, X or E5 with 5. Using 5 leaves 2 on the table |
| 3 | J1 to C3 with 3, rival on C3 | Rival goes to J1, one hit |
| 4 | Pawns on S, B3 taken by a rival or by oneself, both dice 3 | From S only A3 |
| 5 | A3 to J1 with 2, two rivals on J1 | All stay, no hit |
| 6 | Own pawns on S and A1, both dice 1 | S–B1 or A1–A2, not S–A1 |
| 7 | D1 to K1 with 4, rivals on D2 and D3 | Rivals stay |
| 8 | Last pawn on M3, roll 1, table 4 | Only M4. With a 2 it reaches F |
| 9 | Last pawn on M3, roll 4, table 5 | Pass, table die becomes 4 |
| 10 | Seat 1 of 3 finishes | Seats 2 and 3 still have a turn, then seat 1 wins |
| 11 | Two seats finish in one round, hits 0–0, 1–1, 0–2, 3–2 | Shared, shared, second, first |
| 12 | Round 60 ends; one side has one pawn on F and 24 steps left | Loses to two on F and to 20 steps, beats none on F and 27 steps, shares with 24 steps unless hits differ |
| 13 | Resignation with two seats | The other seat wins |
| 14 | Resignation on turn after rolling 5, table 3 | Pawns gone, next seat rolls, table die 3 |
| 15 | Removal out of turn | Turn and roll stay, pawns gone |
| 16 | Last seat of the round is removed, another seat has finished | Match ends, that seat wins |
| 17 | Three seats, one resigned, one removed | The last one wins |

## Bot

`chooseAction(view, playerId)` is a pure function of the public view: no memory, no randomness and no
way to see coming dice. It rolls, and then scores each legal move: steps gained, steps a hit costs a
rival, minus the steps its own pawns on open cells could lose. The danger counts which rolls let a
rival hit, knowing the die it would leave on the table. The last five steps count as equal, because
the exact finish takes about as long from any of them.

## Measurements

MEASURED, Node 24.24.0 on an Apple M6, 10,000 seeded matches per line, 17 s in total:

```sh
node games/race-board/scripts/simulate.mjs 10000
```

| Line-up | Turns p10 / median / p90 / max | Wins by seat, shared wins split | Shared |
| --- | --- | --- | --- |
| 2 bots | 30 / 36 / 44 / 82 | 49.9 / 50.1% | 3.6% |
| 3 bots | 45 / 51 / 60 / 84 | 32.9 / 33.1 / 34.0% | 4.4% |
| 4 bots | 60 / 68 / 76 / 96 | 24.6 / 23.4 / 26.0 / 26.0% | 5.9% |
| 4 random | 68 / 80 / 92 / 124 | 24.0 / 24.0 / 25.7 / 26.4% | 2.4% |
| bot first, 1 random | 28 / 34 / 46 / 86 | bot 88.9% | 0.7% |
| bot second, 1 random | 28 / 34 / 46 / 90 | bot 89.8% | 0.6% |
| bot first, 3 random | 56 / 64 / 80 / 120 | bot 82.1% | 1.4% |
| bot last, 3 random | 52 / 64 / 80 / 124 | bot 84.2% | 1.2% |

- **First player:** no advantage found. One standard error is about 0.5 points with two seats and 0.4
  with four, so with four bots the later seats may have a small edge of one to two points.
- **Choice:** with four bots, 93.7% of turns offer two or more legal moves (88.0% with two). This counts
  moves, not how hard the decision is. 1.6% of turns are forced passes and a match has 6.0 hits.
- **Round limit:** reached in none of the 80,000 matches. The longest took 45 rounds.
- **Time:** ASSUMED 9 to 13 seconds per turn for people, which gives 10 to 15 minutes for a median
  match of 68 turns. Play tests must confirm this. Two players need about half as long.

## Options we compared

MEASURED with an early prototype and its bot, 1,000 to 2,000 matches per option. The prototype was not
kept, so these rows cannot be re-run from the repository; they only explain the choices.

| Question | Result | Choice |
| --- | --- | --- |
| Shared table die, or one die only | Four seats: 95% against 83% of turns with a choice, 1% against 5% passes | Shared die |
| End at once, or finish the round | First of four seats wins 32% against 27% | Finish the round |
| Bypass of 11, 9 or 8 steps | 3%, 6 to 8% and 26% of the moves land on it (four seats) | 8 steps: a real alternative to X |
| Hit back to the street's start, or to S | Median 70 against 78 turns, slowest tenth 80 against 99 | Street's start: shorter, less harsh |
| Exact finish, or any larger die | Median 68 against 64 turns, 1.3% against 0% passes | Exact: a tense end at little cost |
| Same-round finish: always share, or compare hits | About 21% against 6% shared wins (four bots, product code, 2,000 matches) | Compare hits |

## UI wireframe

```text
+----------------------------------+
| Round 7        [menu] [resign]   |
| > Ada  o 1 home     Bora ^ 0     |
|   Cem  # 0          Deniz + 2    |
|                                  |
|        board (17 x 9 grid,       |
|        turned upright on a       |
|        narrow phone)             |
|                                  |
|  Your die [5]   Table die [2]    |
|  "Bora gets the die you leave"   |
|  [ Move J1 to X ]   [ Cancel ]   |
+----------------------------------+
```

Choose a die, then a pawn, then a marked target; one button confirms. A target shows a warning if it
hits a rival, and the die left for the next player is always visible. On a pass the UI says why and
which die now lies on the table.

## Accessibility

- Every seat has a shape as well as a colour (circle, triangle, square, cross), also on small pawns.
- Pocket, junction and open cell differ in outline, not only in colour.
- Several pawns on a junction show shape and count, for example "Ada 2, Cem 1".
- Keyboard: 1 and 2 choose the die, arrows or Tab walk through the legal moves only, Enter confirms,
  Escape cancels. Focus never lands on a cell that cannot be chosen.
- Moves have a text form from cell names: "Pawn from J1 to X with 5. Table die is now 2." A live region
  announces rolls, hits, passes and the turn.
- Touch: the first tap selects, the second confirms. Close targets are also listed as buttons.
- Animations are optional and carry no information of their own.

## Not in version 1

Teams, other maps, a changeable number of pawns, clocks, bot levels, a bot that takes over a seat that
left.
