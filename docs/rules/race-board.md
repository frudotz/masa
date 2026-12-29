# Kızma Birader (working title), version 1

Module: `games/race-board`, for 2 to 4 players. The classic race with one die and four pawns, as
people in Turkey know it. Rules in our own words; no publisher's artwork, text or product name is
used. The title is provisional.

## Sources

All accessed 2026-12-28.

- **R** Rekor Oyun, game page with rules: https://www.rekoroyun.com/kizma-birader.html
- **R2** Rekor Oyun, how-to guide: https://www.rekoroyun.com/nasil-oynanir/kizma-birader-nasil-oynanir
- **B** 1001 Oyun, rules guide: https://1001oyun.com.tr/rehber/kizma-birader-kurallari
- **K** Oyun Kütüphanesi: https://www.oyunkutuphanesi.com/oyun/kizma-birader
- **A** Aydınlık: https://www.aydinlik.com.tr/haber/kizma-birader-nedir-ve-nasil-oynanir-kizma-birader-oyununun-kurallari-neler-527244
- **H** Hürriyet Aile: https://www.hurriyet.com.tr/aile/kizma-birader-nasil-oynanir-oyunun-kurallari-nelerdir-kizma-birader-kac-kisiyle-oynanir-41900704
- **P** Posta: https://www.posta.com.tr/anne-cocuk/cocukluk/kizma-birader-nasil-oynanir-kizma-birader-oyun-kurallari-nelerdir-2636480
- **V** Turkish Wikipedia: https://tr.wikipedia.org/wiki/K%C4%B1zma_birader
- **O** Özarık Zeka: https://zeka.ozarik.org/oyun/kizmabirader/

These are web guides and online versions. We found no official federation text, and H and P share much
of their wording.

## Board

An 11 by 11 cross with a shared track of 40 cells. Each player has a yard with four places, a coloured
start cell and four home cells. It is plain data in `games/race-board/src/board.ts` (`track`,
`corners`), with x and y for drawing.

```text
       0  1  2  3  4  5  6  7  8  9 10   x
   0   *  *        o  o  B        *  *
   1   *  *        o  b  o        *  *
   2               o  b  o
   3               o  b  o
   4   A  o  o  o  o  b  o  o  o  o  o
   5   o  a  a  a  a     c  c  c  c  o
   6   o  o  o  o  o  d  o  o  o  o  C
   7               o  d  o
   8               o  d  o
   9   *  *        o  d  o        *  *
  10   *  *        D  o  o        *  *
   y

  A B C D start cells   a b c d home cells   * yard   o track
```

Pawns move clockwise: from A along the top arm to B, then C and D. A pawn walks 40 track cells, its
start cell being the first, and then turns into its own home row, from the edge towards the centre.
Seats sit at A, B, C, D in turn order. Two players sit opposite each other, at A and C; three use A, B
and C.

The state keeps each pawn's progress: 0 in the yard, 1 on the own start cell, 40 on the last track
cell, 41 to 44 at home. `pointOf` turns it into a place on the board.

## Rules as implemented

- All pawns start in the yard. The first seat in the room config begins.
- Roll one die and move one pawn by the full number. Who can move must move, but chooses the pawn.
- A 6 can bring a pawn from the yard to the start cell. After playing a 6 the player rolls again.
- Landing on a single rival pawn sends it back to its yard. By default two own pawns cannot share a cell.
- Pawns may be passed on the track unless the table uses blocks and a rival has formed one.
- Home needs an exact number. Pawns inside home are safe and may not be passed.
- With no legal move the turn passes by itself. The roll entry includes this, so it costs no message.
- The first player with all four pawns at home wins, and the match ends at once.

## Choices where versions differ

A table can choose the three rolls (`tries`: **3** or 1), the extra roll after a hit
(`hit`: **pass** or again) and two-pawn blocks (`block`: **no** or yes).
The bold values are the defaults.

| Point | Choice | Sources and other views |
| --- | --- | --- |
| Three rolls (choice) | By default a player with pawns in the yard and none on the track rolls up to three times. The first roll that can be played ends the tries. | B states this condition. H and P: often three rolls at the beginning. K: if the players agree. R and R2 do not have it, so one roll per turn can be chosen. |
| 6 with pawns in the yard | Free choice: bring a pawn out or move another one | R, R2, A, K. No source makes it compulsory. |
| Leaving the start cell | Not compulsory. By default an own pawn there blocks the yard. | R says both. No Turkish source found that forces it. |
| Hitting | Not compulsory | R: any playable pawn may be chosen. R2 shows it as a preference. No source forces it. |
| Passing own pawns at home | Not allowed | R, the only source that covers it. The others allow passing in general or on the track (H, P, K, V). |
| Several sixes | The third 6 in one turn is not played and the turn ends | A and O: the turn passes. B: the last move is void. R2: no second extra roll. R, K and V name no limit. |
| 6 that cannot be played | The turn passes | R: the player who rolls a 6 and moves a pawn rolls again; without a pawn to play the turn passes. |
| Start cell as a safe cell | Not safe | R warns that a rival entering with a 6 hits a pawn there. B protects it. V mentions safe areas without naming them. |
| Extra roll after a hit (choice) | None by default. Where chosen, a hit brings one more roll; a hit with a 6 brings only the one roll of the 6. | O has it. The research for the choices found one more source and one that limits it to some tables. |
| Blocks of two pawns (choice) | With blocks on, two pawns of one colour on the shared track form a block. A rival cannot hit either pawn, pass the cell, or enter from the yard onto it. | **SOURCED (P-12, accessed 2026-12-29)** [Mynet](https://www.mynet.com/kizma-birader-nasil-oynanir-kurallari-nedir-190101216360), [Oyna](https://oyna.lol/kizma-birader/). R, H, P, V and K describe one pawn per cell. |
| Who begins | Seat order | R2, A: the highest roll begins. We leave this out: it needs extra dice rounds and ties, and the measured gain is small with two and four seats. |
| Playing on for second place | No | B, R rank the others. Our match ends with the winner. |

**ASSUMED (open details)** A player may pass their own block and move either pawn away.
A third pawn may not join. The same rules apply to start cells, where a single rival pawn can
still be hit. A rival block on your start cell prevents entry on a six. Home cells still hold one
pawn each and cannot be passed. If a block leaves you without a legal move, the usual roll and
pass rules apply. The 300-round limit still settles a game in which the positions remain blocked.

## Endings and the bound

- **Finished:** four pawns at home.
- **Last player:** the only seat still playing wins at once. Resignation is possible at any time.
- **Round limit:** a safety net of our own, not part of the game people know. After round 300 the match
  ends: most pawns at home, then most steps made by all pawns together. Seats equal in both share the
  win. In simulation no match came near it.

**Every match ends.** Each turn is finite: at most two rolls without a move while trying for a 6, then
at most three more rolls, because two played sixes leave one roll and a third 6 ends the turn. Each
of these three rolls has at most one move, so a turn has at most 2 + 3·2 = 8 entries. Where a
hit brings a roll, a turn has at most two more entries for each of the `4·(n-1)` rival pawns, because
rivals bring nothing out during it; the table below is for the default. A turn always
passes to a later seat or to the next round. With `n` seats there are at most 300·n turns, `n-1`
resignations and `n-2` removals:

| Seats | Bound on entries | Largest number of rolls measured |
| --- | --- | --- |
| 2 | 4,801 | 314 |
| 3 | 7,203 | 583 |
| 4 | 9,605 | 906 |

The tests check the bound on random matches and reach exactly eight entries in one turn.

## Dice

The module never makes a random number. `roll` carries no value; the authority passes the result of the
commit-and-nonce round (ADR-0002, section 3, six sides) as the fact of that entry. A missing or wrong
fact is refused, and so is a value sent by the player. A roll cannot be repeated or taken back: the
rolls above are new ones that the rules give.

**Every roll is one commitment round.** Plan for about 150 rolls with two seats and 450 with four, see
below. Tries without a 6 and extra rolls count too.

## Resigning, reconnecting and leaving

- **Reconnect:** nothing changes in the game. The state is open and complete, so a returning seat gets
  the checkpoint and the entries after it. The module has no clocks.
- **Resigning:** all pawns of the seat leave the board, also those at home. Its turns are skipped. It
  cannot win, but stays a member that signs entries.
- **A seat is removed** (ADR-0003, 3 or 4 seats): `remove-seat` with the certified removal as its fact.
  The board changes as for resigning, and the seat can do nothing more. On its own turn an unused roll
  is dropped and the next seat begins; out of turn the running turn stays as it is.
  - Without a certified removal the action is refused, so no player can throw another one out.
  - At least three members must be present before a removal. With two, ADR-0003 has no removal: the
    room ends the match as abandoned.
- A dice round that was not opened when a seat left is retried as ADR-0002 says. Its result belongs to
  the next `roll` in the log, whoever makes it.

## Test vectors

Worked out by hand from this page; the numbers are used in `games/race-board/src/rules.test.ts`.
Positions give the progress of the four pawns. With two seats, a rival at progress `p` stands on the
cell that is `p + 20` for the other (`p - 20` above 20).

| # | Position and rolls | Expected |
| --- | --- | --- |
| 1 | Opening: 5, 1, 3 | Two more tries, then the turn passes |
| 2 | Opening: 2, 4, 6, then 3 | Pawn to 1, extra roll, pawn to 4, turn passes |
| 3 | 0 0 40 41: 5 | No tries with a pawn on the track, turn passes |
| 4 | 0 0 43 44: 5, 4, 1 / 0 0 0 42: 5, 2 | Three tries, pass / the 2 must be played at home |
| 5 | 0 0 5 9: 6 | Yard, 5 or 9 may move |
| 6 | 0 0 1 9: 6 or 2 | Only 1 or 9; the start cell is taken, but 1 need not move |
| 7 | 0 0 0 22, rival on 5: 3 | Pawn on 25, rival back in the yard |
| 8 | Rival on our start cell: 6 / we stand on our start cell, rival on 19 rolls 2 | Rival hit / we are hit |
| 9 | 0 0 10 22, rival on 5: 3 | 10 may move instead of hitting |
| 10 | 0 0 7 10: 3 / 5 | Only 10 may move / 7 passes 10 to 12 |
| 11 | 22 rolls 4 past rivals on 4 and 5 | No hit |
| 12 | 0 38 40 43: 1, 2, 3, 4, 5 | 38, 40 or 43; only 40; only 38; only 38; none |
| 13 | We stand on 41, rival moves to 21 | No contact |
| 14 | 6, 6, 6 with a pawn on 1 | Pawn on 13, third 6 not played, turn passes |
| 15 | 39 42 43 44: 6 | Pass, no extra roll |
| 16 | 0 0 35 42: 6, then 5 | Pawn to 41, then the turn passes without tries |
| 17 | 39 42 43 44: 2 | Wins at once |
| 18 | Round 300: 0 0 43 44 against 0 39 40 44 / 0 0 0 44 against 0 0 6 42 / against 0 0 2 42 | First / second / shared |
| 19 | Resignation with two seats | The other seat wins |
| 20 | Resignation on turn after a roll | Pawns gone, next seat rolls |
| 21 | Removal out of turn | Turn and roll stay, pawns gone |
| 22 | Three seats, one resigned, one removed | The last one wins |

## Bot

`chooseAction(view, playerId)` is a pure function of the public view: no memory, no randomness and no
way to see coming dice. It rolls, and otherwise scores each legal move by its own progress, the
progress it takes from rivals, and the danger for its pawns, counted as the rolls with which a rival
could hit them. It likes to run its front pawn home.

## Measurements

MEASURED, Node 24.24.0 on an Apple M6, 10,000 seeded matches per line, with bots and random players
only, never with people. The second number picks one line-up, so they can run in parallel:

```sh
node games/race-board/scripts/simulate.mjs 10000 3
```

| # | Line-up | Rolls p10 / median / p90 / max | Rounds median / max | Wins by seat |
| --- | --- | --- | --- | --- |
| 1 | 2 bots | 123 / 152 / 191 / 313 | 56 / 111 | 51.4 / 48.6% |
| 2 | 3 bots | 215 / 277 / 357 / 583 | 65 / 132 | 37.0 / 33.0 / 30.0% |
| 3 | 4 bots | 339 / 449 / 589 / 906 | 75 / 156 | 25.5 / 25.0 / 24.5 / 25.1% |
| 4 | 2 random | 128 / 159 / 200 / 314 | 59 / 109 | 51.3 / 48.8% |
| 5 | 4 random | 315 / 403 / 515 / 778 | 68 / 130 | 25.7 / 25.1 / 24.2 / 25.1% |
| 6 | bot, random | 123 / 151 / 192 / 301 | 56 / 113 | bot 78.4% |
| 7 | random, bot | 124 / 152 / 192 / 308 | 56 / 110 | bot 77.2% |
| 8 | bot, 3 random | 313 / 409 / 529 / 884 | 69 / 151 | bot 45.7% |
| 9 | 3 random, bot | 316 / 409 / 529 / 873 | 69 / 144 | bot 44.1% |

- **Entries per match, mean:** 281 with two bots, 502 with three, 800 with four.
- **First player:** about 1.4 points above an even share with two seats and 0.5 with four; one standard
  error is 0.5 and 0.4 points. With three bots the seats differ more, 37.0 against 30.0%. ASSUMED
  reason: the empty fourth corner makes the distances between seats unequal.
- **Bot:** an even share against three random players would be 25%. Luck decides much of this game.
- **Choice:** 40.1% of rolls offer two or more moves with two bots, 35.8% with three and 31.9% with
  four. About one turn in ten passes without any move. Four bots make 32.8 hits per match.
- **Round limit:** reached in none of the 90,000 matches; the longest took 156 of 300 rounds.
- **Time:** ASSUMED 4 to 6 seconds per roll, which gives 30 to 45 minutes for a median match of four and
  10 to 15 minutes for two. Network time per dice round comes on top and is not measured here.

## UI wireframe

```text
+----------------------------------+
| Round 12       [menu] [resign]   |
| > Ada  o home 1     Bora ^ 0     |
|   Cem  # home 2     Deniz + 0    |
|                                  |
|      board, 11 x 11 cross        |
|                                  |
|      Die [6]   Roll again after  |
|  [ Bring a pawn out ]            |
|  [ Move pawn 2: 9 to 15 ]        |
+----------------------------------+
```

The player taps the die, then a highlighted pawn; the target is marked, with a warning if it hits a
rival. A second tap confirms. While trying for a 6 the UI shows the tries left. On a pass it says why.

## Accessibility

- Every seat has a shape as well as a colour (circle, triangle, square, cross), on pawns, start cells,
  home cells and yards.
- Start and home cells differ from track cells in outline, not only in colour.
- Keyboard: Space rolls, arrows or Tab walk through the movable pawns only, Enter confirms, Escape
  cancels.
- Moves have a text form: "Ada: pawn from cell 9 to 15." A live region announces rolls, tries left,
  hits, passes and the turn.
- Touch: the first tap selects, the second confirms. The same moves are listed as buttons, so nobody has
  to hit a small pawn.
- Animations are optional and carry no information of their own.

## Not in version 1

House rules as settings, teams, two dice, playing on for second place, a roll for who begins, clocks,
bot levels, a bot that takes over a seat that left.
