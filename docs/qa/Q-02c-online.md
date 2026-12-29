# Q-02c: rooms and online matches

2026-12-29, branch `fix/Q-02c-online`. MEASURED on one Mac (macOS arm64, Node 24.24.0, local workerd, Playwright 1.66.1) unless a line says otherwise. Nothing was deployed. Playwright WebKit and several browser contexts on one computer are not real-device evidence.

## Six people in one room (color-cards)

**Product defect, fixed.** The room service and the relay frame codec stopped at four seats (`SEATS` and `maxRelaySeats`), while the menu, the table and the rules offer six. The fifth join got `refused`, whatever the network.

| Candidate | Result |
|---|---|
| `ENTER_RATE`, 30 per 60 s and address | Ruled out. A join, by link or code, costs 1 request and 1 socket. Six people need 12 entries including the host's own, and 24 if all six also reload in the same minute. Limit unchanged |
| Relay leases | Ruled out. Whole matches of six took 490 to 1,251 frames (6 matches), so 2 to 5 of the 40 leases |
| Test harness | Ruled out. The harness only had no test above four |
| Seat limit | The cause. Now 6 in both places. The bytes of a frame are laid out as before |

Two more places assumed four:

- The host sent about 10 relay messages per move with six, one for each guest, because an item larger than one guest's share (788 bytes with five guests, 1,333 with three) went out alone. Such items now go out as shared parts when that takes fewer messages: 5 per move. Before this change the room closed the host's socket in the test after all six had reloaded.
- A chat line could be too large for its share and wait for ever. It is now refused at once.

Cost from `experiments/r06-cost/model.mjs`. No limit or reservation was raised; every room already reserves one block.

| | Worker requests | DO requests | Rows |
|---|---|---|---|
| Room of 4 | 12 | 17.15 | 34 |
| Room of 6 | 16 | 22.25 | 42 |
| One reserved block | 36 | 55 | 94 |

A synthetic relayed match of 150 moves takes 4 leases with six seats and 3 with four.

**What remains:** over the relay the host may send 120 messages a minute. With six that is 44 for the setup and 5 a move, so about 15 moves in the first minute and 24 a minute afterwards (calculated). Faster play waits. Direct links have no such limit.

Tests: `full-room.test.ts` (4 and 6 people, one address, link and code, whole relayed match, everybody reloads) and `online-full.spec.ts` (six browser contexts, real rate limit; direct in Chromium and Firefox, relay in WebKit).

## Matrix

R = all ten games over the relay, `lifecycle.test.ts`. S = all ten, `soak.test.ts`. E = browser, the games named. W = worker, network or status tests, not specific to a game.

| Case | Covered by |
|---|---|
| Create with options, join by link, start | R, S |
| Join by code | color-cards (`full-room`), E checkers, W |
| Knock, deny, unanswered, lost connection | E checkers, W |
| Whole match | S (long runs), older whole-match tests |
| Guest reload, host reload | R, S |
| Guest or host leaves for good | R |
| Resign, rematch, change of game and options | R |
| Resign while loading | E pisti only |
| Chat | E, W |
| Relay only | R, S |
| Relay quota used up, back the next day | chess in the lobby (R file), W during a match |
| Offline and back; away longer than the limit | R, S |
| Two actions at once, double press | S; E checkers for the buttons |
| Host starts while somebody joins, late visitor | color-cards (R file), E |
| Same person in two tabs | E checkers, W |
| Wrong code, locked room, room full | E, W |
| Odd names | W (7 forms), E |
| Clocks up to 13 h wrong | S |

## Soak

Random legal players through the real runtime, with cuts, reloads, lost frames, double presses and wrong clocks, 4 processes. Seed 21 before the fixes: 46 matches, 9,710 moves. Seed 31 after them: 32 matches, 7,411 moves, color-cards also with six. No divergence, no leak, no exception, no unfinished match. A test proves that the check notices a leaked card or fleet.

Largest relay frame in both runs, limit 4,096 bytes: chess 2,204, checkers 2,201, fleet 2,203, backgammon 2,051, color-cards 4,096, race-board 4,095, okey 4,095, okey-101 4,096, pisti 4,095, batak 4,096. Long items are split to fill a frame, so values at the limit are expected.

## Defects

Each fixed one had a failing test first, except number 7 and the button part of number 6, whose tests were written with the fix.

| # | Severity | Defect | State |
|---|---|---|---|
| 1 | High | The fifth and sixth player of color-cards could not enter a room | fixed |
| 2 | High | A knock nobody answered left the visitor waiting for ever and the host with a dead button | fixed: ends after a minute, "Yeniden çal" |
| 3 | High | A visitor whose connection dropped while knocking read "Oda kapandı" | fixed: the same knock goes on. After a reload the visitor is asked to knock again |
| 4 | Medium | An emoji cut in half, or a direction mark, made a name fail with "Kod ya da link hatalı" | fixed |
| 5 | Medium | After a reload in the lobby the host's game and rules were gone while the guest still saw them | fixed: the host's page stores its table |
| 6 | Medium | A double click on "Hazırım" or on the lock undid itself | fixed |
| 7 | Medium | Remove, lock, admit and new link did nothing, without a word, while the socket was down or closing | fixed: a message says so |
| 8 | Low | A player still joining was shown as "bağlantısı koptu" | fixed: "bağlanıyor" |
| 9 | Low | A visitor during a running match read "Kurucuya bağlanınca hazır olabilirsin" | fixed |
| 10 | Low | The client's message count starts at zero after a reload, the room's does not. More than 150 messages of one seat in a minute close its socket, and the page waits a minute. Seen only at test speed | open |
| 11 | Low | A START that is not agreed in 15 s is given up without a message. From reading the code; reproduced in `session-faults.test.ts` | fixed in `fix/Q-03-small`: the host reads that not everyone agreed, and can start again |
| 12 | Low | If the room refuses a lock or a new link because of too many changes (20 and 5 in 10 minutes), the page says nothing. From reading the code; reproduced for the lock in `online-door.spec.ts` | fixed in `fix/Q-03-small`: "Çok sık denendi" for any change the room refuses this way |

Number 3 can add up to two more knocks for each visitor, each one refused resume and one join. The existing limit of three tickets per knock caps it. No protocol or trust rule changed.

## Firefox: the remove click without effect

Not reproduced: 43 runs of that test on the changed build. In the room service a kick needs no quota, is written once and is then told to everybody; no race found there. The client did have a silent loss (number 7), which fits the symptom but is **not proven** to be the cause. If it returns, the page now shows whether the room was out of reach. The missing `load` event was not looked into.

## Not tested

- BLOCKED: real phones, real Wi-Fi and mobile networks, Safari. No devices or deployment here.
- A page really hidden by the system for minutes. The runtime tests cut the connection for longer than the limit instead.
- Reload during an animation was not aimed at in the browser; the soak reloads at random moments without a screen.
- A direct match of six was played for 16 presses, not to its end. The whole match of six ran over the relay.
- Firefox ran only the door, full-room and overfilled-lobby tests, not all online specs.
