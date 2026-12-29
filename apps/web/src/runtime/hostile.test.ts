import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import type { Json } from '@masa/game-sdk';
import type { Start } from '@masa/lobby';
import type { Secret } from '@masa/game-fleet';
import { Storage } from '@masa/storage';
import { Batak } from './batak';
import { Cards } from './cards';
import { Yuzbir } from './okey-101';
import { Pisti } from './pisti';
import { tableOf } from './port';
import type { Intent, Port } from './port';
import { Replay } from './replay';
import {
  choose,
  commitFleet,
  dealFacts,
  Engine,
  fleetFacts,
  isDealt,
  layout,
  legal,
  name,
  rollFacts,
  salt,
  shuffle,
  terms,
  turns,
} from './rules';
import type { GameId } from './rules';
import { Tiles } from './tiles';

/** What a modified guest can put in a move. Nothing of it may stop the host or keep it busy. */
const SEED = 20261228;
const games: Record<GameId, number> = {
  backgammon: 2,
  batak: 4,
  checkers: 2,
  chess: 2,
  'color-cards': 4,
  fleet: 2,
  okey: 4,
  'okey-101': 4,
  pisti: 4,
  'race-board': 4,
};
const start = 'masa-json-i1-sha256-v1:' + '0'.repeat(64);
const ids = Object.keys(games) as GameId[];
const types = [
  ...['move', 'roll', 'pass', 'resign', 'claim-draw', 'offer-draw'],
  ...['accept-draw', 'commit', 'fire', 'claim', 'answer', 'open', 'withhold'],
  ...['play', 'draw', 'take', 'discard', 'finish', 'show', 'lay', 'add'],
  ...['swap', 'deal', 'bid', 'trump', 'remove-seat', 'call', 'catch', 'double'],
];
const odd = fc.oneof(
  fc.constantFrom<Json>(
    ...[null, true, '', '__proto__', 'constructor', 'length', 'toString'],
    ...[-1, 0, 1, 52, 105, 106, 1.5, 2 ** 31, Number.MAX_SAFE_INTEGER],
    ...['0', [], {}, [null], [[]], [0, 0, 0], { length: 3 }],
  ),
  fc.constantFrom<Json>(
    Array.from({ length: 3000 }, (_, i) => i % 106),
    Array.from({ length: 800 }, () => [0, 1, 2]),
    'a'.repeat(9000),
  ),
  fc.integer({ min: -2, max: 110 }),
  fc.array(fc.integer({ min: 0, max: 105 }), { maxLength: 14 }),
);
const invented = fc
  .tuple(
    fc.constantFrom(...types),
    fc.dictionary(
      fc.constantFrom(
        ...['from', 'to', 'path', 'card', 'colour', 'tile', 'tiles', 'sets'],
        ...['melds', 'cell', 'claim', 'seat', 'layout', 'salt', 'commitment'],
        ...['nonce', 'steps', 'pawn', 'promotion', 'reason', 'moves', 'row'],
        ...['value', 'suit', 'announce', 'target', 'joker', 'move', 'as'],
      ),
      odd,
      { maxKeys: 5 },
    ),
  )
  .map(([type, rest]) => ({ ...rest, type }) as Json);
const sample = <T>(arbitrary: fc.Arbitrary<T>, numRuns: number, seed = SEED) =>
  fc.sample(arbitrary, { numRuns, seed });
const seedOf = fc.tuple(fc.nat(), fc.nat(), odd);
/** A real move with one of its values changed, which gets past the first checks. */
function bent(real: Json, [at, depth, value]: [number, number, Json]): Json {
  if (typeof real !== 'object' || real === null) return value;
  const keys = Object.keys(real);
  if (keys.length === 0) return value;
  const key = keys[at % keys.length]!;
  const inner = (real as Record<string, Json>)[key]!;
  const next = depth % 3 === 0 ? value : bent(inner, [at >> 2, depth, value]);
  if (Array.isArray(real)) return real.with(Number(key), next) as Json;
  return { ...real, [key]: next } as Json;
}

test.each(ids)(
  '%s: a hostile move never throws and is judged fast',
  async (game) => {
    const seats = Array.from({ length: games[game] }, (_, seat) => seat);
    const facts = isDealt(game) ? shuffle(game) : null;
    const { options } = terms(game).settings as { options?: never };
    const engine = await Engine.create(
      game,
      'm',
      seats,
      0,
      options ?? {},
      facts,
    );
    const fleets: Secret[] = [];
    let slowest = 0;
    let step = 0;
    for (; step < 60; step++) {
      const [seat] = turns(engine.project(null));
      if (seat === undefined) break;
      const view = engine.project(seat);
      const real = [
        choose(view, seat),
        ...legal(view, seat).slice(0, 6),
      ].filter((move) => move !== null) as unknown as Json[];
      const { state, rules } = engine;
      const tries = [
        ...(await sample(invented, 60, SEED + step)),
        ...(await sample(seedOf, 60, SEED - step)).map((change, i) =>
          bent(real[i % real.length] ?? null, change),
        ),
      ];
      for (const input of tries)
        for (const actor of [name(seat), name((seat + 1) % seats.length)]) {
          const began = performance.now();
          const answer = rules.validate(state, input, { actor });
          slowest = Math.max(slowest, performance.now() - began);
          if (!answer.ok) expect(typeof answer.code).toBe('string');
        }
      let move = choose(view, seat)!;
      let given: Json = null;
      if ('shots' in state) {
        const secret = (fleets[seat] ??= layout());
        if (move.type === 'place') {
          const { layout: ships, salt: value } = secret;
          const commitment = await commitFleet(start)(seat, ships, value);
          move = { type: 'commit', commitment };
        }
        given = await fleetFacts(state, start, seat, move, secret);
      } else if (move.type === 'roll') given = rollFacts(state);
      else if (isDealt(game)) given = dealFacts(state, move);
      const entry = await engine.prepare(seat, move as Json, 0, 1, given);
      if (!entry) break;
      await engine.apply(entry);
    }
    expect(step).toBeGreaterThan(9);
    expect(slowest).toBeLessThan(1000);
  },
  120000,
);

const ports = {
  batak: Batak,
  'color-cards': Cards,
  okey: Tiles,
  'okey-101': Yuzbir,
  pisti: Pisti,
} as const;
test.each(ids)(
  '%s: the host refuses hostile input without failing',
  async (game) => {
    const seats = [0, 1];
    const signed = {
      ...terms(game),
      match: 'm',
      room: 'r',
      authority: 0,
    } as unknown as Start;
    const table = tableOf(signed, 0, seats, new Storage(new IDBFactory()))!;
    const Kind = game in ports ? ports[game as keyof typeof ports] : Replay;
    const port: Port = new Kind(table);
    const at = (revision: number) =>
      ({
        ...{ start, epoch: 1, revision, at: 1, members: seats },
        epochs: [{ number: 1, members: seats, authority: 0, grant: null }],
      }) as never;
    let revision = 1;
    const first = await port.decide(at(1), null);
    if (first) {
      await port.apply(at(1), first as never, null, first.secret);
      revision++;
    }
    const inputs = [
      ...(await sample(invented, 200)),
      ...(await sample(odd, 100)),
      ...(await sample(odd, 60)).map(
        (nonce) => ({ type: 'roll', nonce }) as Json,
      ),
    ];
    for (const payload of inputs)
      for (const opening of [
        undefined,
        null,
        payload,
        { action: payload, salt: salt() },
      ] as Json[])
        for (const seat of seats) {
          const intent = {
            ...{ kind: 'ACTION', room: 'r', start, epoch: 1, revision },
            ...{ previous: start, actionId: revision, seat, payload },
          } as unknown as Intent;
          await port.decide(at(revision), intent, opening);
          expect(
            await port.check(at(revision), {} as never, intent, payload),
          ).toBe(false);
        }
  },
  120000,
);
