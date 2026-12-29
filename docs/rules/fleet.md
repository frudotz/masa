# Amiral Battı (working title), version 1

Module: `games/fleet`, for 2 players. The classic pencil-and-paper game on squared paper: hide a fleet,
search for the other one. Grid, ships and rules are the familiar ones (`docs/DECISIONS.md`, "Familiar
games"). Text, ship names and artwork are our own, and no commercial product name is used. Facts below
about length, balance and the bot are MEASURED with bots or random players, never with people.

## In one minute

Hide five ships in your sea. Then take turns: name one cell of the rival's sea, and the rival says
miss, hit or sunk. Whoever finds the whole fleet first wins, but the round is always played to its
end. After the match both players open their fleets, and both devices check every answer.

## Grid and ships

10 by 10 cells, columns A to J, rows 1 to 10. Cells are numbered 0 to 99 by row: 0 is A1, 9 is J1, 99
is J10.

| Ship | Turkish name | Cells |
| --- | --- | --- |
| flagship | amiral gemisi | 5 |
| frigate | fırkateyn | 4 |
| corvette | korvet | 3 |
| minelayer | mayın gemisi | 3 |
| cutter | karakol botu | 2 |

- Ships are straight, across or down, and lie wholly on the grid. 17 cells in all.
- Ships may not overlap or touch along a side, also not end to end. Corners may touch.
- A placement is `{ at, direction }`: the left or top cell, and `across` or `down`. A layout lists the
  ships in the order above.
- **Corvette and minelayer have the same length.** Trading their places gives the same sea and the same
  answers, and the rival cannot tell which one was sunk. It is another text, though, and so another
  commitment. A device must store and open exactly the layout it committed, never a sorted copy.

Two layouts used in the tests. In `west` the cutter and the frigate meet at a corner (F5, G4):

```text
west  A B C D E F G H I J       east  A B C D E F G H I J
   1  # # # # # . # . . #          1  # # . . . . . . . .
   2  . . . . . . # . . #          2  . . . . . . . . . .
   3  # # # . . . # . . #          3  . # # # # . . . . .
   4  . . . . . . # . . .          4  . . . . . . . . . .
   5  . . . . . # . . . .          5  . . . . . . # . . .
   6  . . . . . # . . . .          6  . . . . . . # . . #
   7  . . . . . . . . . .          7  . . . . . . # . . #
   8  . . . . . . . . . .          8  # # # . . . . . . #
   9  . . . . . . . . . .          9  . . . . . . . . . #
  10  . . . . . . . . . .         10  . . . . . . . . . #
```

## Rules as implemented

1. **Placing.** Each player sends a commitment to the whole layout, in any order, once. Play starts
   when both are there. From then on nobody can move a ship without being found out at the end.
2. **Shots.** The first seat in the room config begins. Seats take turns one shot at a time, **whatever
   the answer** (`hit`: `pass`, the default). No cell twice.
   Where the table chose `hit`: `again`, a seat shoots until a miss or until nothing is left to hit. The
   turn then follows from the answers: a false miss takes a shot away, a false hit gives one. Like every
   false answer it is found after the match, and a player who gave one never wins. The other shots of a turn
   after a false hit prove nothing in the check, because without it the turn had ended.
3. **Answers.** The owner says `miss`, `hit` or `sunk`. `sunk` means that this shot found the last cell
   of a ship. Which ship is not said, but the hits show its length.
4. **End of play.** At the end of a round, one turn each, when the answers say that a whole fleet is sunk
   (`sunk`), or after all 100 cells of both seas (`no-targets`, impossible unless somebody broke a rule). If both
   fleets go down in one round, the players share the win.
5. **Resigning** is possible at any time during play, also out of turn. The check still follows.
   Leaving before both fleets are placed ends the match at once without a result.
6. **Opening.** Each player reveals layout and salt, in any order. The match is over when both have, or
   when one has not and will not.

**Every match ends.** Two commitments, at most 100 shots and 100 answers per seat, and two openings or
one opening and one refusal: at most `2 + 400 + 2 = 404` log entries (`entryLimit`). A resignation
takes the place of at least one missing answer, so it adds nothing. There is no undo. The tests reach
the bound exactly and check that random matches stay within it. The bound counts entries, not time: a player can
still stall, and then the room's pause rule applies (ADR-0003).

## Check after the match

Both devices replay every shot against the opened layouts (ADR-0002, section 4).

| Status | When | Winner |
| --- | --- | --- |
| `confirmed` | Both openings match, both layouts are legal, every answer was true | As the answers said |
| `awarded` | One player broke a rule, and the other one's win is proven anyway | The honest player |
| `no-result` | A rule was broken and no win of an honest player is proven | Nobody |
| `not-verified` | A layout was not opened, or layout and salt do not give the commitment | Nobody |

The verdict names one `fault` per seat, the first in this check: `false-answer` with the shot, the answer and the truth, `illegal-layout`,
`commitment-mismatch` or `withheld`. `claimed` says who won according to the answers alone; the UI must
never show it as the result.

A win against a rule breaker is **proven** when that player resigned, or when the honest player's shots
cover every cell of the opened fleet, whatever the answers said. Shots that a false hit gave away do not count (rule 2).

Our readings where the ADR leaves room:

- A player who gave a false answer never wins, even after truly sinking everything. If the honest
  player's win is not proven, there is no result.
- An opening that does not match proves nothing, so it counts like a refusal.
- A reveal of the wrong form (not five placements) is rejected and counts as not opened.
- Spectators see both layouts once they are opened. They are worth nothing after the match.

`verifyMatch` computes all hashes and the verdict again on the player's own device. Use it before
showing a result, and with the third argument when the rival is gone and no further entry is possible.

## Trust limits

- **A lie is found only after the match**, when both fleets are open. During play a false answer looks
  like a true one, and the game cannot stop it. We claim no more than that.
- A cheater can spoil a match: lying, refusing to open or disconnecting can turn a loss into "no result"
  or "not verified". It cannot turn it into a win.
- Refusing to open hides whether that player lied. The result only says that the layout was not opened.
- The module cannot tell how random a salt or a layout is. A predictable salt gives the layout away.
- A player can always tell a spectator or a friend where the ships are.
- A modified app or a taken-over device sees its own fleet, never the rival's, because that never
  arrives before the opening.

Text before "Ready" (ADR-0002, section 6): "Filonun yeri maç bitene kadar cihazında kalır. Maç sonunda
iki yerleşim karşılaştırılır."

## Commitment and salt

`fleetCommitment(sha256, start, seat, layout, salt)` from `@masa/protocol`: SHA-256 over the START hash,
the seat, a 32-byte salt and the layout. It cannot be reused in another match or by the other seat.

There are few layouts. MEASURED, `node games/fleet/scripts/count-layouts.mjs` (exact count, Node 24.24.0): 2,898,771,376
fleets by their cells, about 2^31.4. With corvette and minelayer trading places that makes 5,797,542,752 different
layouts, about 2^32.4. A plain hash could be searched through. The 256-bit salt prevents that. The module never
makes a salt. The caller takes 32 bytes from the browser's cryptographic source, new for every match,
and passes them in as a fact. Anything but 64 hex digits is refused.

`placeFleet(random)` for "place for me" and for bots also needs a cryptographic source in real matches.

## Public and private fields

| Field | Who sees it |
| --- | --- |
| `players`, `commitments`, `shots` with answers, `end`, `verdict`, `withheld` | Everybody |
| `openings` (layout, salt, whether they match) | Everybody, but empty until play has ended |
| `own` in a view, `secret` in an event | The owner only |
| `secrets` in the full state | Never leaves the device |

- **Each device runs its own copy of the match.** It passes its own secret as the fact of its own
  `commit` and `null` for the rival's. The host therefore never holds the guest's layout. Only a local
  match against a bot holds both, and there the views still hide them.
- The rival's `reveal` needs the fact "matches the commitment". Every device works it out with `opens`
  before it signs. It must not take over the host's word.
- **Engine hashes, checkpoints and entries stay on the device.** They differ between the two devices,
  because each contains another secret. Compare the spectator's snapshot instead: it is the same on
  both. Everything in it is public.
- Errors are the same for every layout of the rival. The text of a thrown error names no field.
- Do not log `commit` or `reveal` entries, and do not export a replay before the match is over.

### Size of a view

A view holds `shots` as one text per seat, three characters a shot: the cell in two digits, then `m`,
`h`, `s`, or `?` while the answer is due. `05m17h42?` is F1 miss, H2 hit, C5 waiting. `matchOf(view)` gives
the normal list back, for `duty`, `targets`, `chooseShot` and `verifyMatch`. The full state keeps the list.

The reason is the wire format: a list may have at most 64 items, and a relay frame 4,096 B. MEASURED:
as objects, more than 64 shots per seat were refused, and 100 per seat took 5,800 B in a VIEW message.
The largest view now has 2,004 B, and 2,498 B as a whole VIEW message: 200 shots, both layouts open, two
faults, 64-character ids and the owner's secret. One frame to one receiver has room for 4,060 B, so it is
never split. A test in `match.test.ts` fixes both numbers.

A frame that carries copies for two receivers leaves 2,015 B each. Send a long snapshot to one receiver
at a time.

## Reconnecting

What a player needs **on their own device** to go on:

1. Layout and salt, stored before the commitment is signed. No one else has a copy.
2. The signing key of the room session and the stored votes, as for every game (ADR-0002, ADR-0003).

Shots, answers and commitments are public, so the rival can send them again. After a short loss of
connection nothing changes, and there are no clocks in the module.

**If layout and salt are lost** (storage cleared, private window closed), the player can no longer
answer truthfully or open the fleet. No server can restore them, and the rival must not. The app should say so
and offer to resign and then send `withhold` for its own seat. The match ends as `not-verified`. It must
not guess answers and must not accept a new commitment.

A rival who does not open the fleet: after 120 s the player who has opened may close with `withhold`, if the
room certifies the time limit as a fact. If the rival is gone, no entry can be signed by both any more;
then `verifyMatch(…, rivalSeat)` gives the same verdict on the device alone. If the rival disappears
during play, the match is abandoned after the pause (ADR-0003). There is no change of host.

## Test vectors

Worked out by hand from this page; used in `games/fleet/src/rules.test.ts`. The first seat has `west`,
the second `east`.

| # | Position | Expected |
| --- | --- | --- |
| 1 | `west` with the flagship at G8 across, or the frigate at G8 down | Illegal: over the edge |
| 2 | `west` with the corvette at A1 or A2 | Illegal: on the flagship, below the flagship |
| 3 | `west` with the minelayer at A4 across, or the cutter at G5 down | Illegal: beside the corvette, in line with the frigate |
| 4 | `west` itself | Legal: cutter and frigate touch only at a corner |
| 5 | Shots at `west`: F1, A3, F5, F6, C3, G5, B3 | miss, hit, hit, sunk, hit, miss, sunk |
| 6 | First seat hits with its first shot | The second seat shoots next |
| 7 | First seat sinks everything in round 17 | Second seat still shoots, then both open: first seat wins |
| 8 | Both sink everything in round 17 | Shared win |
| 9 | Second seat denies the 17th hit, first seat resigns | `awarded` to the first seat; shot 16 (from 0) was `sunk`, not `miss` |
| 10 | Second seat says "miss" for A1, first seat resigns | `no-result` |
| 11 | As 10, but the second seat resigns | `awarded` to the first seat |
| 12 | First seat lies once and then truly sinks everything | `no-result` |
| 13 | As 12, but the second seat's shots cover the whole fleet too | `awarded` to the second seat |
| 14 | Both lie | `no-result`, two faults |
| 15 | Every answer is "miss" | Play stops after 100 rounds, 404 entries in all, `no-result` |
| 16 | Wrong salt, salt or commitment of the other seat, another layout, one ship moved | `not-verified`, `commitment-mismatch` |
| 17 | Minelayer committed on top of the corvette, one shot, rival resigns | `no-result`, `illegal-layout` |
| 18 | As 17, but all its cells have been shot | `awarded` to the other seat |
| 19 | One seat refuses, or the time limit passes | `not-verified`, `withheld` |
| 20 | Corvette and minelayer trade places, committed and opened the same way | `confirmed`, same answers as `east` |
| 21 | As 20, but opened the other way round | `not-verified`, `commitment-mismatch` |

Secrecy is tested with pairs of matches that differ only in one player's layout and salt. The rival,
a spectator and a stranger must get the same views and events, also when that player refuses to open.
The commitment is the same text in both matches: these tests show that the module leaks nothing, and rely
on SHA-256 and the salt for the commitment itself. Planted leaks make them fail.
One pair differs only by corvette and minelayer trading places, with the whole fleet sunk.

## Bot

`chooseShot(match, seat)` is a pure function of the public shots and answers: no memory, no randomness.
It counts in how many ways the ships still missing can cover each cell. Once a ship is hit, it
counts only places through that hit. After the first sunk ship of three cells it still looks for the
second one. Equal cells: the first one. `chooseAction` adds the answers and the
opening from the bot's own secret. The bot does not try to notice lies.

The bot always starts with the same cell and answers the same position in the same way. Someone who
studies it can hide better against it.

## Measurements

MEASURED, Node 24.24.0 on an Apple M6, 5,000 seeded matches per line, one process per line-up:

```sh
for i in 0 1 2 3; do node games/fleet/scripts/simulate.mjs 5000 $i & done; wait
```

| Line-up | Rounds p10 / median / p90 / max | Wins by seat, shared wins split | Shared | Most entries |
| --- | --- | --- | --- | --- |
| 2 bots | 30 / 36 / 43 / 54 | 51.1 / 48.9% | 4.4% | 220 |
| bot first, 1 random | 32 / 39 / 48 / 60 | bot 100.0% | 0.0% | 244 |
| bot second, 1 random | 32 / 40 / 49 / 60 | bot 100.0% | 0.0% | 244 |
| 2 random | 86 / 94 / 98 / 100 | 50.2 / 49.8% | 9.3% | 404 |

- **First seat:** no advantage found. One standard error is about 0.7 points.
- "Random" never follows up a hit, so it is a weak rival. The result against people is unknown.
- **Time:** ASSUMED 6 to 10 seconds per shot for people, which gives 7 to 12 minutes for the 72 shots
  of a median match between bots. Play
  tests must confirm this.

## UI wireframe

```text
+--------------------------------+
| Round 12       [menu] [resign] |
| Bora's sea         sunk 2 of 5 |
|     A B C D E F G H I J        |
|  1  · · o · · · · · · ·        |
|  2  · x x · · o · · · ·        |
|  3  · · · · · · · · o ·        |
|  4  · · · · o · · · · ·        |
|     ...                        |
|  Chosen: F6        [ Fire ]    |
|--------------------------------|
|  Your sea (small)  lost 1 of 5 |
|  Last answer: C2, hit          |
+--------------------------------+
```

- **Placing:** tap a ship, tap a cell, turn button, "place for me", "ready". Illegal places say why.
- **Playing:** tap a cell, then confirm. The app gives the player's own answer by itself.
- **End:** both seas side by side, false answers marked, one sentence for the status. For
  `not-verified`: "Bora did not open the fleet, so this result is not verified."

## Accessibility

- Miss, hit and sunk differ in shape (ring, cross, filled cross) and in text, not only in colour.
- Keyboard: arrows move over the cells, Enter chooses, Enter again confirms, Escape cancels, R turns
  a ship. A field for a cell name such as "F6" does the same.
- Each cell has a text name: "F6, not tried", "B2, hit". A live region announces shot, answer and turn.
- On a 360 px wide phone, ten columns and the row numbers leave about 32 px per cell, less than a comfortable
  touch target. So the first tap only chooses, and a second control confirms.
- No time pressure and no flashing. Animations are optional and carry no information of their own.

## Not in version 1

Other grids or fleets, several shots in a turn, another shot after a hit, special shots, clocks, bot levels, detecting lies during play, two people
on one device.
