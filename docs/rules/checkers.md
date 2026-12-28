# Turkish draughts (Dama), version 1

Module: `games/checkers`. Rules in our own words. All sources accessed 2026-12-28.

## Sources

- **T** Turkish Draughts Federation (TÜDAF), Turkish Draughts Rules V4.0:
  https://turkdamasi.org.tr/wp-content/uploads/2022/11/Turkish_Checkers_Rules_Tudaf.pdf
- **T23** TÜDAF tournament rules 2023: https://turkdamasi.org.tr/turk-damasi-turnuva-kurallari-2023/
- **F** World Draughts Federation (FMJD), Turkish Draughts: https://www.fmjd.org/downloads/td/TD_eng.pdf
- **M** MindSports: https://mindsports.nl/index.php/the-pit/592-turkish-draughts
- **W** Wikipedia: https://en.wikipedia.org/wiki/Turkish_draughts
- **L** Ludoteka: https://www.ludoteka.com/games/turkish-draughts/rules

The worked examples 1–10 in **T** are test vectors in `games/checkers/src/rules.test.ts`
(positions transcribed from its diagrams).

## Rules as implemented

- 8×8 board, all squares used. Each side has 16 men on its second and third ranks. White moves
  first; the first player in the room config is White. (T, F)
- A man moves one square forward or sideways. It captures by jumping an adjacent enemy to the
  empty square beyond, forward or sideways. (T, F)
- A king moves any number of empty squares along a rank or file. It captures one enemy at any
  distance on such a line and lands on any empty square behind it before the next piece. (T, W)
- Capturing is compulsory, and the chain that takes the most pieces must be played. Kings and men
  count the same, and neither has priority. Among equal chains the player chooses. (T, F)
- Each captured piece leaves the board at once, so a later jump may cross its square. (F, W)
- A king may not reverse direction by 180° between two captures. (T, M)
- Promotion happens at the end of the move. A man that reaches the far row in the middle of a
  chain goes on capturing sideways as a man. (T, T23, F, M)
- A player with no legal move on their turn loses, whether captured out or blocked. (F, M, W)

## Draws and other endings

- One piece each, man or king: drawn at once, even if the player to move could capture. (T, F)
- The same position with the same player to move for the third time: drawn automatically. (T, T23, L)
- 32 moves in a row (16 each) with no capture and no forward step of a man: drawn. See below.
- Resignation at any time. A draw offer at any time; the other player accepts it, or declines it
  by moving. (T)

## Choices where the sources differ or are silent

| Point | Choice | Other view |
| --- | --- | --- |
| No-progress limit | 32 plies. L gives 32 king moves; we also count a man's sideways step, so only a capture or a forward step restarts it. This adaptation is ours (ASSUMED) and caps the stored history at 32 positions. | T, F: no number; T23 lets a referee declare a draw, and we have no referee. |
| King against a lone man | Draw (T, F, W) | L agrees; some play it as a win for the king (noted by M and W). |
| Man on the far row mid-chain | Stays a man until the move ends (T, F, M) | Some sites crown it at once. |

## Not in version 1

House and tournament rules: touch-move, announcing captures or a coming king, a limit of two draw
offers per game (T23), a win for a king against a lone man, huffing, clocks.
