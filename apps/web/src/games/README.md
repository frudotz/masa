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

`session.ts` is the seam. `openSession` asks for a `MatchFeed` (`feed.ts`: `subscribe`, `act`,
`shown`, `stop`). Today `local/` answers with a real match in memory, bots included. The online
runtime (P-06) returns its own feed there; no table changes.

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
