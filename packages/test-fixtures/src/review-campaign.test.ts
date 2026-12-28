import { expect, test } from 'vitest';
import type { EpochEvent, Tip, WireMessage } from '@masa/protocol';
import { authenticate, encodeWire } from '@masa/protocol';
import { match, Model, roomPort } from './epoch-harness.test-helper';

/**
 * A second campaign, written for the review. Compared with the P-02 campaign it first plays several
 * moves, lets the deviating seat sign tips and entries outside the pool, delivers votes and clash
 * evidence, leaves some entries unchecked and stops seats at random. J1 to J4 and J7 are the
 * invariants of the shared Model.
 */
const matches = await Promise.all([3, 4, 5].map((size) => match(size)));

function generator(seed: number): () => number {
  let state = (seed * 0x9e3779b1) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

type Report = { depth: number[]; epochs: number[]; clashes: number };

async function run(seed: number, report: Report): Promise<void> {
  const random = generator(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  const pick = <T>(items: readonly T[]) => items[below(items.length)];
  const size = 3 + below(3);
  const { trust, start } = matches[size - 3]!;
  const bad = random() < 0.2 ? null : below(size);
  const game = new Model(trust, start, size, bad, 'none');
  const honest = game.honest();
  const fake = (revision: number): Tip => ({
    revision,
    hash: 'masa-json-i1-sha256-v1:' + String(below(3)).repeat(64),
  });
  const verify = (message: WireMessage) =>
    authenticate(encodeWire(message), roomPort, trust);
  let loser = below(size);

  async function deviate(): Promise<void> {
    if (bad === null) return;
    const epoch = 1 + below(game.openings.length + 2);
    // Model.commits counts an epoch without a GRANT as fully signed, because its member list is empty.
    if (game.members(epoch).length === 0) return;
    const scope = { room: trust.room, start: start.id, epoch, seat: bad };
    const known = [...game.entries.values()].map(({ tip }) => tip);
    const tip =
      random() < 0.75 && known.length ? pick(known)! : fake(1 + below(6));
    const kind = below(5);
    if (kind <= 1)
      await game.publish(
        bad,
        game.body(
          random() < 0.3 ? { revision: 0, hash: start.id } : tip,
          epoch,
          bad,
          random() < 0.1 ? bad : null,
        ),
        false,
      );
    else if (kind === 2)
      await game.publish(bad, { kind: 'VOTE', ...scope, tip }, false);
    else if (kind === 3 && loser !== bad)
      await game.publish(
        bad,
        { kind: 'CONSENT', ...scope, removed: loser, tip },
        false,
      );
    else {
      const grant = game.grants.at(-1);
      if (grant?.grant.body.members.includes(bad)) {
        const other = game.bases.at(-1)?.body;
        if (other)
          await game.publish(
            bad,
            { ...other, seat: bad, tip: random() < 0.6 ? other.tip : tip },
            false,
          );
      }
    }
  }

  async function receive(seat: number, message: WireMessage | undefined) {
    const packet = message && (await verify(message));
    if (!packet) return;
    const crash = random() < 0.95 ? 'none' : 'before-sign';
    await game.handle(
      seat,
      { kind: 'receive', packet, gameChecked: random() < 0.95 },
      crash,
    );
  }

  /** Everyone sees the newest messages, in random order. The certificate is often held back. */
  async function round(): Promise<void> {
    const share = random() < 0.4 ? 0 : 0.85;
    const authority = game.authority(game.openings.length + 1);
    if (authority !== bad)
      for (let again = 0; again < 2; again++)
        await game.offer(authority, random() < 0.02 ? 0 : null, 'none');
    else await deviate();
    const seats = honest.toSorted(() => random() - 0.5);
    for (const seat of seats)
      await receive(seat, game.proposals.at(-1)?.message);
    const newest = [...game.entries.values()].at(-1);
    if (bad !== null && newest && random() < 0.6) {
      const epoch = newest.message.body.epoch;
      if (game.members(epoch).includes(bad))
        await game.publish(
          bad,
          {
            kind: 'VOTE',
            room: trust.room,
            start: start.id,
            epoch,
            seat: bad,
            tip: newest.tip,
          },
          false,
        );
    }
    for (const seat of seats)
      if (random() < share) await receive(seat, game.voteCertificates().at(-1));
  }

  async function recover(): Promise<void> {
    const share = random() < 0.4 ? 0 : 0.7;
    for (const seat of honest) {
      if (seat === loser) continue;
      const events: EpochEvent[] = [
        { kind: 'pause', absent: loser },
        { kind: 'removal-window', seat: loser },
        { kind: 'consent' },
      ];
      for (const event of events)
        if (random() < 0.97) await game.handle(seat, event);
    }
    if (bad !== null && bad !== loser && random() < 0.95) {
      const model = game.consents.at(-1)?.body;
      if (model)
        await game.publish(
          bad,
          {
            ...model,
            seat: bad,
            tip: random() < 0.7 ? model.tip : fake(1 + below(4)),
          },
          false,
        );
    }
    await game.grant();
    for (let pass = 0; pass < 3; pass++)
      for (const seat of honest) {
        await receive(seat, game.grants.at(-1));
        for (const { message } of game.entries.values())
          if (random() < 0.7) await receive(seat, message);
        for (const certificate of game.voteCertificates())
          if (random() < share) await receive(seat, certificate);
        await game.handle(seat, { kind: 'choose-base' });
        await receive(seat, game.openings.at(-1));
        const other = game.bases.at(-1)?.body;
        if (
          bad !== null &&
          other &&
          game.members(other.epoch).includes(bad) &&
          random() < 0.8
        )
          await game.publish(bad, { ...other, seat: bad }, false);
      }
  }

  for (let change = 0; change < 3; change++) {
    const rounds = 1 + below(5);
    for (let index = 0; index < rounds; index++) {
      await round();
      if (random() < 0.15) await deviate();
    }
    for (let noise = 0; noise < 6; noise++) {
      const seat = pick(honest)!;
      const entries = [...game.entries.values()];
      const choice = random();
      if (choice < 0.4)
        await receive(
          seat,
          pick([
            pick(entries)?.message,
            pick(game.voteCertificates()),
            pick(game.openings),
            pick(game.grants),
          ]),
        );
      else if (choice < 0.6) {
        const vote = pick([...game.votes]);
        const by = vote && pick([...vote[1]]);
        if (vote && by) {
          const [epoch, revision, hash] = vote[0].split('/');
          await receive(seat, {
            body: {
              kind: 'VOTE',
              room: trust.room,
              start: start.id,
              epoch: Number(epoch),
              seat: by[0],
              tip: { revision: Number(revision), hash: hash! },
            },
            sig: by[1],
          });
        }
      } else if (choice < 0.7 && entries.length > 1) {
        const [first, second] = await Promise.all(
          [pick(entries)!, pick(entries)!].map(({ message }) =>
            verify(message),
          ),
        );
        if (first && second)
          await game.handle(seat, { kind: 'clash-evidence', first, second });
      } else if (choice < 0.72)
        await game.handle(seat, { kind: 'stop', reason: 'timeout' });
      else await deviate();
    }
    await recover();
    const members = game.members(game.openings.length + 1);
    loser = pick(members)!;
  }
  report.depth.push(
    Math.max(...honest.map((seat) => game.states[seat]!.history.length)),
  );
  report.epochs.push(
    Math.max(...honest.map((seat) => game.states[seat]!.epochs.length)),
  );
  report.clashes += honest.some(
    (seat) => game.states[seat]!.endReason === 'clash',
  )
    ? 1
    : 0;
  // An honest authority signs once per slot, so a clash is proof against the deviating seat.
  for (const seat of honest) {
    const clash = game.states[seat]!.clash;
    if (clash?.some(({ body }) => body.seat !== bad))
      throw new Error('Clash blames an honest seat');
    if (game.states[seat]!.endReason === 'store-lost')
      throw new Error('store-lost without a lost store');
  }
}

test('a deeper and more hostile campaign finds no safety violation', async () => {
  const report: Report = { depth: [], epochs: [], clashes: 0 };
  const failures: string[] = [];
  const first = Number(process.env.REVIEW_SEED ?? 1);
  const runs = Number(process.env.REVIEW_RUNS ?? 400);
  for (let seed = first; seed < first + runs; seed++)
    try {
      await run(seed, report);
    } catch (error) {
      failures.push(seed + ': ' + (error as Error).message);
    }
  const count = (list: number[], least: number) =>
    list.filter((value) => value >= least).length;
  const reached = {
    runs,
    clashes: report.clashes,
    depth3: count(report.depth, 3),
    depth6: count(report.depth, 6),
    epoch2: count(report.epochs, 2),
    epoch3: count(report.epochs, 3),
  };
  console.log('review campaign', JSON.stringify(reached));
  expect(failures).toEqual([]);
  expect(reached.depth3).toBeGreaterThan(runs / 10);
  expect(reached.epoch2).toBeGreaterThan(runs / 10);
  expect(reached.epoch3).toBeGreaterThan(0);
}, 300_000);
