# Theme: one kitchen table

**Idea.** Masa means table, so the site is one: a water-green formica kitchen table with a metal edge, seen
from above. Pages differ only in how close you lean. Home: the games lie on it. Room: one step back, you see
the chairs and who has come. Game: you lean in until only the board is left. End: the board stays as it was
and the score paper lies next to it. There are no panels, because a table has none.

## General pages

- **Type.** Asap (variable, weight 400-800, width 80-100%), slightly rounded like print on a game box. Names and
  headings 800 at 88% width, text 500 at 17-18 px, minimum 16 px (board coordinates are smaller). Figures are lining and tabular.
- **Colour, by role.**

| Role | Value | Contrast |
| --- | --- | --- |
| Table, ground of home and end | `#a9cdc4` | ink on it 9.6 |
| Floor, ground of the room | `#e3e7e2` | ink on it 13.2 |
| Ink: text, outlines, focus | `#16211f` | |
| The one thing to press now | `#b5281c`, white text | 6.4 |
| Paper: fields, secondary buttons, menu | `#ffffff` | |
| Metal edge | `#46524f` | |

- **Spacing.** Steps of 4: 8, 12, 20, 28, 40. Groups are separated by space or one ink line, never by a box.
- **Buttons.** 48 px high, 8 px corners, 2 px ink outline. At most one red button per screen; quiet actions
  are underlined words. Pressed moves down 2 px. Unavailable is a dashed outline, not grey text.
- **States.** Focus: 3 px ink line plus white ring. Empty seat: dashed. Your turn: the words "Sıra sende" in the
  same place, plus a sign on the board. Colour is never the only sign.
- **Voice.** As you would say it at the table: "Nazlı kapıda.", "Buyur et", "3 kişiyle başla", "Masadan kalk". Short,
  "sen", no praise, no slogans, no technical words. Errors say what to do next.
- **When a game opens** the theme keeps the menu button, the typeface and the words. Surface, material and
  motion belong to the game.

## Games

- **Kızma Birader: the folded cardboard board and plastic pawns.** Full-colour corners, printed ring track, a fold
  line, names printed in the corners. Pawns hop cell by cell; a beaten one slides home. The die is a real
  turning cube. Each colour has its own mark (dot, triangle, square, diamond). Sound: die on formica, pawn tick.
- **Amiral Battı: two pages of a squared school notebook.** The screen is the paper; one square is one cell. Ships are
  hatched in blue pen, a hit is a red cross, a miss a blue dot, a sunk ship is ringed, marker pen shows the
  last shot. Marks are drawn, not faded in. All words are handwritten. Sound: pen strokes, paper.
- **Dama: a plain wooden board on coffeehouse marble.** One wood, scored lines, no chequering. Turned discs with grooves;
  a king is two discs stacked. Taken discs lie in a row beside the board. Sound: wood on wood.
- **Satranç: the roll-up vinyl mat of school clubs.** Two flat tones, our own Staunton drawings, moves in Turkish
  letters (Ş V K F A). Pieces slide, nothing bounces. Sound: a soft felt tap.
- **Renkli Kartlar: cards in your hand on a dark cross-stitched tablecloth.** Each colour owns a shape: red tulip, blue
  drop, green leaf, yellow sun. The number sits inside it. Playable cards stand higher in the hand; a dashed
  stitch shows the direction. Sound: card on cloth.

## Licences

- Asap, SIL OFL 1.1, `fonts/OFL-Asap.txt`. Subset to Turkish, 34 KB.
- Patrick Hand, SIL OFL 1.1, `fonts/OFL-PatrickHand.txt`. Subset, 15 KB, only for the pen texts.
- All boards, pieces, cards, die, wood and cloth are drawn by code in `js/`, AGPL-3.0-only as the repository.
