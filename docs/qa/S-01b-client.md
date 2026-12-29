# S-01b: security review of the client and of fair play

Scope: `apps/web`, `packages/{network,game-engine,game-sdk,storage,ui,i18n}` and `games/*`, seen by a
guest or a host with a modified client, somebody with an old link, and a hostile web page. The room
service, `packages/protocol`, `packages/lobby`, dependencies and CI were reviewed separately.

Environment: macOS, Node 24.24.0, Playwright 1.66.1, local room service, 2026-12-29. No real devices.

## Fixed

Each code fix has a test that failed before it. The change of wording has none.

| Defect | Who could use it | Test |
| --- | --- | --- |
| Rack points of a 101 hand sent as text passed the range check and were joined to the score | host | `runtime/okey-101.test.ts` |
| A card match at the turn limit could name nobody, or a player who had left, as the winner | host | `runtime/cards.test.ts` |
| Deeply nested settings of a table broke every later change of a guest's page | host | `network/src/session-faults.test.ts` |
| Messages of one seat could wait without a limit, which filled the memory and held up the others | any seat with a direct link | `network/src/session-faults.test.ts` |
| "Relay only" turned on during a room kept the direct link, so the address stayed visible | no attacker needed | `network/src/transport.test.ts`, `tests/security/address.spec.ts` |
| A setting changed while the page was loading reset the others, "relay only" among them | no attacker needed | `lib/preferences/preferences.test.ts` |
| Another site could show the game inside itself and lead clicks | hostile page | `tests/security/frame.spec.ts` |
| Two texts were wrong or silent about the invitation key, the address and what a reset changes | nobody | none |

MEASURED (Node, one run, 100 packets, 1.6 MB of one-byte items): 131 MB of heap were in use before the
limit. One seat can now have 8 MiB waiting, counted with a cost for each item and packet. What is dropped
is asked for again like any other lost message.

## Checked

- Hostile moves: `runtime/hostile.test.ts` sends invented and slightly changed moves to the rules of all
  ten games and to the host. Nothing throws, and the test fails if one judgement takes a second.
- Markup: every `{@html}` draws constants of this repository. Names and chat are text.
- Fair play: turn, seat, replay, epoch, dice, sealed moves, and what each viewer receives.
- Invitation, referrer, service worker scope and cache, content security policy, routes.
- Relay only makes no `RTCPeerConnection`.

## Tests stay local

The online end-to-end tests used the STUN server of the product. `stayLocal` in `apps/web/e2e/online.ts`
now removes it, so that they ask no server outside this computer.
