import { expect, test } from 'vitest';
import { hash } from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { bodyHash, eventDigest, sealAction } from '@masa/protocol';
import type { Body } from '@masa/protocol';
import { cardIds, toyDraw } from './index';
import type { DrawEvent, DrawState } from './index';
import {
  drawTrace,
  newDraw,
  player,
  request,
  roster,
  sha256,
} from './test-support.test-helper';

/** Regression for a finding of the P-02 review (`docs/research/P-02-review.md`). */
function fixed<T>(
  name: string,
  arrange: () => Promise<T>,
  desired: (facts: T) => void,
): void {
  test(name, async () => desired(await arrange()));
}

const start = 'masa-json-i1-sha256-v1:' + '1'.repeat(64);

function permutations(items: readonly number[]): number[][] {
  return items.length === 0
    ? [[]]
    : items.flatMap((item, index) =>
        permutations(items.filter((_, at) => at !== index)).map((rest) => [
          item,
          ...rest,
        ]),
      );
}

// H5, part 1: ENTRY.event as a plain digest of the event.
fixed(
  'a guest cannot read the drawn card from the event digest',
  async () => {
    const players = roster(3);
    const deck = [...cardIds].reverse();
    const engine = await newDraw(players, deck);
    const next = await engine.prepare(
      players[0]!,
      request(engine.position, 1, { type: 'draw' }),
      () => ({ at: 1, facts: null }),
    );
    if (!next.ok || next.value.duplicate) throw new Error('Expected a draw');
    const position = { start, epoch: 1, revision: 1 };
    const salt = 'a1'.repeat(32);
    const { event } = next.value.entry;
    const digest = await eventDigest(sha256, 'hidden', position, event, salt);
    await expect(
      eventDigest(sha256, 'hidden', position, event, null),
    ).rejects.toThrow('salt');
    // The opponent's projection hides the card, but the signed digest has only 18 candidates.
    const seen = await next.value.forViewer(player(players[2]!));
    if (seen.event.type !== 'drawn' || seen.event.card !== null)
      throw new Error('Expected a redacted draw');
    const matches: number[] = [];
    for (const card of cardIds) {
      const guess: DrawEvent = {
        type: 'drawn',
        actor: seen.event.actor,
        card,
        replenished: null,
      };
      const plain = await eventDigest(sha256, 'open', position, guess, null);
      if (plain === digest) matches.push(card);
    }
    return { matches };
  },
  ({ matches }) => expect(matches).toEqual([]),
);

// H5, part 2: why engine hashes stay with the dealer. `eventDigest` is the only public form.
fixed(
  'the engine entry hash gives hidden cards away, so it must stay private',
  async () => {
    const players = roster(2);
    const { initial, entries } = await drawTrace(
      players,
      [...cardIds].reverse(),
      Array.from({ length: 40 }, (_, index) => (index % 4 < 2 ? 1 : 3)),
    );
    let before: DrawState = initial.state;
    let target:
      | { state: DrawState; next: DrawState; entry: AuthorityEntry<DrawEvent> }
      | undefined;
    for (const entry of entries) {
      const next = toyDraw.reduce(before, entry.event, entry.head.at);
      const { event } = entry;
      if (
        event.type === 'drawn' &&
        event.replenished === null &&
        event.actor === players[0] &&
        next.pile.length + next.hands[0]!.length <= 6
      ) {
        target = { state: before, next, entry };
        break;
      }
      before = next;
    }
    if (!target) throw new Error('Trace never reached a small unknown set');
    const { next, entry } = target;
    const own = next.hands[1]!;
    const unknown = cardIds.filter(
      (card) => !own.includes(card) && !next.discard.includes(card),
    );
    const size = next.hands[0]!.length;
    const found: number[][] = [];
    let guesses = 0;
    for (const order of permutations(unknown)) {
      guesses++;
      const hand = order.slice(0, size);
      // Everything else in this state is in the guest's own projection.
      const state = {
        ...next,
        hands: [hand, own],
        pile: order.slice(size),
      } as Json;
      const stateHash = await hash(sha256, 'authority-state', [
        toyDraw.manifest,
        entry.head,
        players,
        state,
      ]);
      const guess = await hash(sha256, 'authority-entry', {
        head: entry.head,
        event: {
          type: 'drawn',
          actor: players[0]!,
          card: hand.at(-1)!,
          replenished: null,
        },
        previousEntryHash: entry.previousEntryHash,
        stateHash,
        receipt: entry.receipt,
      });
      if (guess === entry.entryHash) found.push(hand);
    }
    if (guesses > 720) throw new Error('Expected a small search');
    return { found, hand: next.hands[0]! };
  },
  ({ found, hand }) => expect(found).toEqual([hand]),
);

// H5, part 3: ENTRY.input is defined by signatures.ts as the plain hash of the ACTION body.
fixed(
  'a guest cannot read a withheld private action from the input digest',
  async () => {
    const position = { room: 'r', start, epoch: 1, revision: 9 };
    const move = (card: number) => ({ type: 'pass-face-down', card });
    const action = (payload: Json, actionId: number): Body<'ACTION'> => ({
      kind: 'ACTION',
      ...position,
      previous: start,
      seat: 1,
      actionId,
      payload,
    });
    const salt = 'b2'.repeat(32);
    const sealed = await sealAction(sha256, position, move(13), salt);
    expect(await sealAction(sha256, position, move(13), salt)).toEqual(sealed);
    const input = await bodyHash(sha256, action(sealed, 4));
    const found: number[] = [];
    for (let id = 1; id <= position.revision; id++)
      for (const card of cardIds)
        if ((await bodyHash(sha256, action(move(card), id))) === input)
          found.push(card);
    return found;
  },
  (found) => expect(found).toEqual([]),
);
