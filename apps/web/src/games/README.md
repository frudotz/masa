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
the score paper. `outcome(view)` is `null` while the match runs, then winners, draw and reason. `title`
replaces "no result" where that would be wrong ("Doğrulanamadı"), and `about` is the seat that the
reason names as `{about}`.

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

`session.ts` is the seam. `openSession` asks for a `MatchFeed` (`feed.ts`: `subscribe`, `act`,
`shown`, `stop`). Today `local/` answers with a real match in memory, bots included. The online
runtime (P-06) returns its own feed there; no table changes. The adapter from its `Snapshot` has to

- number the projected events itself, because one revision can carry two, and leave a gap when it
  skipped some;
- put `snapshot.verdict` into `view.verdict` when an opening timed out;
- turn the answers of `act` into `{ ok: true }` or `{ ok: false, code }`.

`local/search.ts` is a small two-ply opponent for checkers and chess, because those modules export no
bot yet. It belongs beside the rules, or in a worker.

## Fields the screens need and the room interface lacks

The screens show all of these now. `lib/connection/room-extras.ts` holds the trial values; move them
into `ConnectionSnapshot` and `ConnectionAdapter` and delete that file.

| Wish                                                | Why                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `knocks: { id, name }[]`, `admit(id)`, `refuse(id)` | The host sees who knocks. "İçeri al" only adds a bot today.                                 |
| `door: 'waiting' \| 'refused'`                      | The guest in front of the door.                                                             |
| `match.stalled: { seat, since }`                    | A move does not arrive although the connection stands: retry, remove, leave.                |
| `removePlayer(seat)` during a match                 | Same place. Today the button ends the match.                                                |
| `away: { seat, since }`                             | A player is gone. The choice to end the match should come after 30 s, which needs the time. |
| `left: { seat, reason }`                            | Somebody got up, lost the connection, or was removed: three different sentences.            |
| relay in use as a fact beside `mode`                | `mode: 'relay'` hides `reconnecting` over a relay.                                          |
| quota reset as a time instead of a label            | We could show the local hour instead of "00:00 UTC".                                        |
| `tally: { name, wins }[]` from the host             | "Bu akşam" is counted on each device and lost on reload.                                    |
| `finishMatch` with several winners                  | It takes one seat id; a shared win and a draw look the same.                                |
| `invite: { roomId, secret, gameId }`                | Copying the link uses `getDemoInviteCredentials`.                                           |
| `startLocalMatch` with players and `shared`         | The room cannot tell a match on one device from one against bots.                           |

`ConnectionSeat.shape` and `.tone` are no longer drawn.
