# Chess, version 1

Module: `games/chess`. Standard chess after the FIDE Laws of Chess, effective 2023-01-01:
https://handbook.fide.com/chapter/E012023 (accessed 2026-12-28). The first player in the room
config is White.

## Movement

All FIDE movement: castling (not out of, through or into check), en passant, promotion to queen,
rook, bishop or knight, and no move that leaves one's own king attacked.

## Endings

Applied automatically, after the move that causes them:

- Checkmate (5.1.1). It takes precedence over the 75-move rule (9.6.2).
- Stalemate (5.2.1).
- Insufficient material, the part of the dead-position rule (5.2.2) that we detect: king against
  king; king and one knight against king; kings with any number of bishops that all stand on one
  square colour. Other dead positions, such as a fully blocked pawn wall, are **not** detected.
- Fivefold repetition (9.6.1).
- 75 moves by each side without a capture or pawn move (9.6.2).

Need a `claim-draw` action from the player to move, otherwise play goes on:

- Threefold repetition (9.2).
- 50 moves by each side without a capture or pawn move (9.3).

The claim may name the intended move (`{type:'claim-draw', move}`) that would create the drawn
position. The move is not played. A wrong claim is rejected without penalty (FIDE adds clock time;
we have no clock here).

Positions repeat when the same pieces stand on the same squares, the same player is to move, and
the castling rights and the legal en passant capture are the same (9.2).

Other actions:

- `resign`, at any time. It is a draw if the opponent has only a king (5.1.2). Rarer positions
  where the opponent cannot possibly mate, although they have more than a king, still count as a loss.
- `offer-draw` at any time, `accept-draw` by the other player. The offer lapses when that player
  moves (9.1). The offer is not tied to the moment between a move and the clock.

## Not in version 1

Clocks, including flag fall, arbiter penalties for illegal moves or wrong claims, touch-move,
Chess960 and other variants, PGN and FEN import or export.

## Own module instead of chess.js

We evaluated `chess.js` 1.4.0: BSD-2-Clause (AGPL-compatible), last registry change 2025-06-14, no runtime dependencies
(https://github.com/jhlywa/chess.js). It was not chosen because it is a mutable class around FEN
and PGN, its published ES build is about 23.6 KB gzip unminified (MEASURED, `gzip -9`, Node 24),
above our 15 KiB aim, and it has no fivefold or 75-move ending. Our state must be plain JSON and
our reducers pure, so we would have wrapped it on every move. The whole module here is 3.1 KB
gzip and is checked against published perft counts.
