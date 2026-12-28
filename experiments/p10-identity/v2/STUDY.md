# Study: how sites where people really play lay out a game

All pages opened on 2026-12-28 with headless Chromium at 1280x800 and 390x844, one visit each, no login and
no consent given. Sizes are MEASURED from the page's own elements in that visit (n = 1 per size).
Not studied: lichess.org and chess.com answered 403 to the automated visit, so we stopped there.
papergames.io has no Ludo page (404). Cookie dialogs on cardgames.io were left open.

## Observations

**lidraughts.org/tv** (https://lidraughts.org/tv), a live draughts game
- Board 614x614 px at 1280x800, 77% of the height. On the phone 390x390: edge to edge, no margin.
- Around it only: two names, two clocks, the move list, taken pieces as small discs ("+1").
- The last move is a tint on two squares. No arrows, no text.
- The phone drops the channel list and puts one player above and one below the board.
- Kings are two stacked discs, drawn slightly from the side, on a flat board. It reads at once.
- Home (https://lidraughts.org/): a 3x3 block of game types is the page. One click starts a search.

**cardgames.io** (https://cardgames.io/checkers/, https://cardgames.io/crazyeights/)
- The game's address opens the game table itself; no lobby in front of it. Rules are below the table.
- Checkers board 413x417 at 1280x800, about 52% of the height: too much frame and headline around it.
- On the phone the same board is 382 of 390 px wide.
- Movable pieces have a bright ring, so a new player knows where to tap.
- Home is a wall of small icons, each showing the game's own pieces.

**battleship-game.org** (http://en.battleship-game.org/)
- Two grids side by side on white, thin blue lines, letters above, numbers on the left. That is all.
- Ships are outlines, like ink on squared paper. "Play" sits inside the empty enemy grid.
- Choosing a random rival or a friend is one line of text. A friend game is a link.
- No phone layout: at 390 px the desktop page is shrunk and cells are far too small to tap.

**Board Game Arena** (https://tr.boardgamearena.com/, /gamelist, /gamepanel?game=ludo)
- The catalogue sells with box art; the board itself is not visible before the game.
- The home page spends its first screen on a slogan and usage numbers. The way to a game is longer.
- Its Turkish page calls Ludo "Kızma Birader", 2-4 players: people search for the familiar name.

**colonist.io** (https://colonist.io/)
- The first screen is a real board in mid-game next to two buttons; the first is "Play with Friends".
- The phone keeps the board picture, shrinks it and moves it above the buttons.

**playok.com** (https://www.playok.com/tr/turkdamasi/, /tr/ludo/, /tr/tavla/)
- Plain page, small picture of the real board, two buttons: log in or guest. Guest is one click.
- Turkish dama is shown as a plain, unchequered light board with discs, as players expect it.
- The phone gets the desktop page shrunk to an unreadable size.

**papergames.io/en/battleship** and **okey.com.tr** (both opened the same way)
- papergames: "Play with a friend" is the first of four buttons; no board on the page.
- okey.com.tr: slogan, gradient, phone mock-up in a rounded card, two buttons. No okey table to be seen.
  It looks like any product page; this is what Masa must not look like.

## What we take as principles

1. The board is the page. At least 80% of the height on desktop, edge to edge on the phone.
2. Names, turn, die or taken pieces, last move. Nothing else stays on screen; the rest is in one menu.
3. One player above, one below on the phone; what you touch sits under the board, near the thumb.
4. Show the last move on the board, not in a panel. Show which pieces can move before the player asks.
5. Home shows the real boards in mid-game under the names people know. One click leads to a room.
6. The friend link is the main road, so it is in the room, large. A code works for those on the phone.
7. No login, no slogan block, no usage numbers.
8. Every game keeps the look of its own object. Sites that force one skin make games feel the same.
