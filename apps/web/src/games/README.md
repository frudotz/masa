# Game tables

One folder per game. Each exports `ui: GameUi` from `ui.ts`, and `catalog/games.ts` imports it lazily,
so a game loads only when somebody sits down to it. Drawings live in `src/art`; home, room, table and
end screen share them. Nothing in `src/art` may import a game module, because home loads it.

## A table draws and reports, nothing else

No network, no storage, no copy of a rule. What can be pressed comes from the module's own
`legalActions`, what an event does from its own `reduceView`. Timers only pace an animation.

| Prop      | Type                             | Meaning                                                                                           |
| --------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `view`    | the game's projected view        | Newest state for this viewer.                                                                     |
| `seat`    | `number \| null`                 | Own seat; `null` for a spectator. With `shared` it follows the turn.                              |
| `names`   | `readonly string[]`              | By seat, in the order of `players`.                                                               |
| `act`     | `(intent) => Promise<ActResult>` | `{ ok: true }` or `{ ok: false, code }`. The shell tells the player about a refusal.              |
| `busy`    | `boolean`                        | Nothing may be sent now: paused, reconnecting, another action on its way.                         |
| `events`  | `{ revision, event }[]`          | The last projected events, oldest first, without gaps. The table animates those it has not shown. |
| `past`    | `Event[]`, optional              | Every event since the match began, for tables that list their moves. Only chess gets it.          |
| `shared`  | `boolean`, optional              | Several people use this device. The board does not turn round and names replace "Sıra sende".     |
| `onshown` | `(revision) => void`, optional   | Everything up to this revision is on the board. Bots and the end screen wait for it.              |

`Final` draws the last board from `view`, `seat` and `names`. `Standings` is optional and adds rows to
the score paper. `outcome(view)` is `null` while the match runs, then winners, draw and reason. `title`
replaces "no result" where that would be wrong ("Doğrulanamadı"), and `about` is the seat that the
reason names as `{about}`.

## Tavla

- The rules take a whole turn. The table keeps the steps so far, asks `nextSteps` what may follow
  and sends one move when nothing follows. Until then steps can be taken back, and a reload starts
  the turn again.
- `routesFrom` in `backgammon/turn.ts` joins steps of one checker. If a point can be reached with and
  without hitting on the way, the way without a hit is taken; to hit, go to that point first.
- Checkers keep their identity in `art/tavla.ts`, so that they glide; the rules only know counts.

## Okey

- `rack.ts` is the player's rack: which tile stands in which row, in quarters of a tile. Tiles that
  touch are a group. It lives in `localStorage` (`masa-okey-racks`), is found again by its tiles, and
  is never part of an intent. `finish` sends the groups as sets, without places or rows.
- A finish first tries the groups on the rack, then `layoutFor`. If neither wins, one line says why.
- Seat + 1 sits to the right, as in the coffee house: throw to the lower right, take from the lower
  left.
- `data-ask` on the table says what is asked of this player: `draw`, `discard` or `deal`.
- With several people on one device `TableScreen` covers the table until the next one uncovers it.
  Nothing hidden is in the page while the cover lies there.

## 101

- Reuses the rack of Okey with its own key (`masa-okey-101-racks`), three shelves on an upright phone.
- `space.ts` gives everything a box for the window, `cloth.ts` lays the sets inside the cloth and picks
  the largest tile that fits. `read.test.ts` lays out whole matches at ten window sizes: nothing
  overlaps or leaves the cloth. If a rule changes how much can lie there, run it first.
- `read.ts` reads the rack: groups that are sets count for "Açılacak". What cannot be laid is said in a
  line, never sent.
- A tile from the left is only lifted at first. `held` keeps it with the moves tried since, worked out
  with the module's own `applyMove`. One `take` with all of them is sent when the tile lies in a set;
  until then "Geri koy" undoes everything and nobody else has heard of it.
- A throw that `fine` puts a price on is asked about first. The last tile of a hand is free.
- `sheet.ts` keeps the lines of the score paper on this device (`masa-okey-101-sheet`). The rules only
  know totals, so on another device earlier hands are one line.
- `data-ask`: `draw`, `use` (a tile is lifted), `discard` or `deal`.

## Batak

- The next player sits to the right. The sort in `hand.ts` alternates suit colours where possible
  and puts aces first. Narrow phones use two overlapping fans. The hit areas are the exposed
  strips of paper, each at least 44 pixels wide. Arrow keys move between cards.
- The auction shows the latest bid or pass at each chair. On reload the current contract and
  passes come from the public table. Superseded calls are not persisted.
- `data-ask` is `bid`, `trump`, `play` or `deal`. A card outside the game's legal list explains
  the obligation. Only a listed play can reach the runtime.
- The fourth card stays with its trick for 1.35 seconds before the packet moves to the winner.
  Reduced motion keeps the reading pause. The score sheet shows the four totals during play,
  then the bid, tricks and hand points alongside them between deals.

## Pişti

- `art/pack.ts` draws the 52 cards; `Table.svelte` lays them out from `space`, in units of a card.
- One tap or a drag upwards throws a card. There is no confirmation, as at a real table a card thrown is thrown.
- The pile is worked out with `faceUpPiles` from the open plays, never from hidden cards. Cards from
  under the first pile are shown to the side that took it, and again on pressing the own heap.
- `names.ts` says who is "we" and "they". People who share a device read names instead.
- `data-ask` on the table says what is asked of this player: `play` or `deal`.

## Games with hidden cards or ships

- A table only ever gets its own cards or ships in `view`. Of the others it draws a number of backs or
  an empty sea, and no element or test id says more.
- Fleet: the table sends `{ type: 'place', layout }`. Whoever answers `act` makes the salt and the
  commitment and keeps both. The table never sees a `commit`.
- Fleet: answers and the opening leave no choice, but nobody else knows the ships. The table sends what
  the module's `chooseAction` says, up to three times. If `view.own` is `null` it cannot, and says that
  the layout is lost.
- Fleet: `outcome` waits for `view.verdict` and never reads `claimed`.
- Colour cards: when the drawn card does not fit, the table passes by itself after 1.1 s.
- Colour cards: `catch` is sent out of turn. `busy` must therefore not be true just because somebody
  else is on turn.

`Playback` plays events one after the other however fast they come. A gap in the revisions, or more
than eight events at once, jumps straight to `view`. A reconnect therefore needs no special case.

## Sounds and rules

- `playSound(name, after?)` from `lib/sound.ts`, called where the piece lands and never for a state that
  was already there. Every sound is computed in the browser; there are no audio files. It does nothing
  while the preference is off or before the first gesture, so a table need not ask.
- The rules texts are `docs/rules/short/<game>.{tr,en}.md`. `rules-text.ts` reads them at build time and
  stops the build when one is missing or has another shape. Correct a rule there, not in a component.

## Where matches come from

`session.ts` is the seam. `openSession` takes a `MatchFeed` (`feed.ts`: `subscribe`, `act`, `shown`,
`stop`). Every match, against bots, on one device or in a room, runs in `src/runtime`;
`runtime-feed.ts` turns its snapshots into a feed. No table knows which kind of match it shows.

- `lib/connection/play.ts` opens and leaves matches. Only `createRoom`, `joinRoom` and `resumeRoom`
  speak to the room service.
- `lib/connection/status.ts` says which note and which buttons a state of the runtime gets.
- A match on this device is kept in IndexedDB and goes on after a reload.
- Without `VITE_ROOM_SERVICE` (an https origin) online play is off, and the built page's content
  security policy allows no address but its own.
- Bots live in `src/runtime/bots.ts`. Online, only Okey, 101, Batak and Pişti have bots. 101 thinks in
  `bot.worker.ts`, as a decision can take longer than a frame.
