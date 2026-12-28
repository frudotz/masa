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
| `shared`  | `boolean`, optional              | Several people use this device. The board does not turn round and names replace "Sıra sende".     |
| `onshown` | `(revision) => void`, optional   | Everything up to this revision is on the board. Bots and the end screen wait for it.              |

`Final` draws the last board from `view`, `seat` and `names`. `Standings` is optional and adds rows to
the score paper. `outcome(view)` is `null` while the match runs, then winners, draw and reason.

`Playback` plays events one after the other however fast they come. A gap in the revisions, or more
than eight events at once, jumps straight to `view`. A reconnect therefore needs no special case.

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
- Bots live in `src/runtime/bots.ts`. Online rooms have no bots.
