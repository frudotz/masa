import { IDBFactory } from 'fake-indexeddb';
import { expect } from 'vitest';
import { hash } from '@masa/game-engine';
import type { Json, Options } from '@masa/game-sdk';
import type { Position } from '@masa/network';
import type { Start } from '@masa/lobby';
import { Storage } from '@masa/storage';
import { certified } from './dealer';
import type { Dealer } from './dealer';
import { tableOf } from './port';
import type { Intent, Proposal } from './port';
import { Yuzbir } from './okey-101';
import { Batak } from './batak';
import { Pisti } from './pisti';
import { choose, sha, terms } from './rules';
import type { Action } from './rules';
import { Tiles } from './tiles';

export const start = 'masa-json-i1-sha256-v1:' + '0'.repeat(64);
const kinds = {
  batak: { Port: Batak, domain: 'batak-view' },
  okey: { Port: Tiles, domain: 'okey-view' },
  'okey-101': { Port: Yuzbir, domain: 'okey-101-view' },
  pisti: { Port: Pisti, domain: 'pisti-view' },
} as const;
type Game = keyof typeof kinds;
type PortOf<G extends Game> = InstanceType<(typeof kinds)[G]['Port']>;
type ViewOf<G extends Game> = NonNullable<PortOf<G>['view']>;
type EventOf<G extends Game> =
  PortOf<G> extends Dealer<ViewOf<G>, infer E> ? E : never;
type Detail<G extends Game> = {
  view: ViewOf<G>;
  event: EventOf<G> | null;
  digest: string;
  common: string;
};

/** What a dealer sends to guest 1 who certifies this, with every digest right. */
export async function forge<G extends Game>(
  game: G,
  at: Position,
  body: Proposal,
  view: ViewOf<G>,
  event: EventOf<G> | null,
) {
  const common = 'a'.repeat(64);
  const value = [at.start, at.revision, 1, view, event] as unknown as Json;
  const digest = await hash(sha, kinds[game].domain, value);
  const entry = { ...body, event: await certified(at, view, event, common) };
  return { entry, detail: { view, event, digest, common } as never };
}

/** The dealer in seat 0 of the room and its guests, without a network. */
export class Deal<G extends Game> {
  revision = 0;
  readonly ports: PortOf<G>[];
  constructor(
    readonly game: G,
    readonly people: number,
    first = 0,
    options?: Options,
  ) {
    const seats = Array.from({ length: people }, (_, seat) => seat);
    const signed = {
      ...terms(game, first, options),
      match: 'm',
      room: 'r',
      authority: 0,
    } as unknown as Start;
    this.ports = seats.map(
      (me) =>
        new kinds[game].Port(
          tableOf(signed, me, seats, new Storage(new IDBFactory()))!,
        ) as PortOf<G>,
    );
  }
  get at() {
    const members = this.ports.map(({ table }) => table.me);
    const revision = this.revision + 1;
    return { start, epoch: 1, revision, at: 1, members } as unknown as Position;
  }
  get table() {
    return this.ports[0]!.view!.table as ViewOf<G>['table'];
  }
  async sign(port: PortOf<G>, action: Action) {
    const { payload, opening } = (await port.submit(this.at, action))!;
    const { epoch, revision } = this.at;
    const intent: Intent = {
      kind: 'ACTION',
      room: 'r',
      start,
      epoch,
      revision,
      previous: start,
      actionId: revision,
      seat: port.table.me,
      payload,
    };
    return { intent, opening: opening as Json };
  }
  async entry(intent: Intent = null, opening?: Json) {
    const { at, ports } = this;
    const [dealer] = ports as [PortOf<G>];
    const decision = await dealer.decide(at, intent, opening);
    if (!decision) return null;
    const body = decision as unknown as Proposal;
    const { secret } = decision;
    const detail = (seat: number) =>
      dealer.detail(secret, seat) as unknown as Detail<G>;
    const answers = await Promise.all(
      ports
        .slice(1)
        .map((port) =>
          port.check(at, body, intent, detail(port.table.me) as never),
        ),
    );
    const commit = async () => {
      for (const port of ports)
        await port.apply(
          at,
          body,
          intent,
          port === dealer ? secret : (detail(port.table.me) as never),
        );
      this.revision++;
    };
    return { body, answers, detail, commit };
  }
  /** The next move before anybody applies it: a bot's, or what a bot would do in that place. */
  async propose() {
    const own = await this.entry();
    if (own) return { ...own, intent: null as Intent };
    const { phase, turn } = this.table;
    const port =
      phase === 'over'
        ? this.ports.at(-1)!
        : this.ports.find((item) => item.seat === turn)!;
    const action = choose(port.view!, port.seat)!;
    const { intent, opening } = await this.sign(port, action);
    return { ...(await this.entry(intent, opening))!, intent };
  }
  async step(): Promise<EventOf<G>> {
    const { answers, detail, commit } = await this.propose();
    expect(answers.every(Boolean), JSON.stringify(detail(0).event)).toBe(true);
    await commit();
    return this.ports[0]!.events[0] as unknown as EventOf<G>;
  }
}
export async function deal<G extends Game>(
  kind: G,
  people: number,
  first = 0,
  options?: Options,
) {
  const game = new Deal(kind, people, first, options);
  const entry = (await game.entry())!;
  expect(entry.answers.every(Boolean)).toBe(true);
  await entry.commit();
  return game;
}
