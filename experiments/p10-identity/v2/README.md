# P-10, second design round

Static prototypes. Open `index.html` from disk; nothing is loaded from the network.
Study in `STUDY.md`, theme and licences in `THEME.md`, renders in `shots/`.

- `npm ci`, then `npx playwright-core install chromium` if no browser is there.
- `npm run shots` renders all screens at 1280x800 and 390x844 and fails on overflow, cut text, small buttons,
  console errors or network requests. `npm run play` plays several turns of every game, partly by keyboard.
- `npm run motor` rebuilds `js/motor.js` from `games/chess` and `games/checkers`, so legal moves are the product's own.

Demo limits: rivals are simple stand-ins in the page, every game on the home page opens the same Kızma Birader room,
sound is described but not made, and the menu entry "Nasıl oynanır?" has no page yet.
