import * as fc from 'fast-check';
import type { WireMessage } from '@masa/protocol';
import { match, Model } from './epoch-harness.test-helper';
import type { Fault } from './epoch-harness.test-helper';

const matches = {
  open: await Promise.all([3, 4, 5].map((size) => match(size))),
  hidden: await Promise.all([3, 4, 5].map((size) => match(size, 'hidden'))),
};

/** Small seeded generator (mulberry32), so a failing run is named by its seed. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Tally = {
  commits: number;
  changes: number;
  clashes: number;
  results: number;
};

async function run(
  seed: number,
  fault: Fault,
  information: 'open' | 'hidden',
  tally: Tally,
  checkSlots: boolean,
): Promise<void> {
  const random = generator(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  const pick = <T>(items: readonly T[]): T | undefined =>
    items[below(items.length)];
  const size = 3 + below(3);
  const { trust, start } = matches[information][size - 3]!;
  // At most one seat deviates, host or guest.
  const bad = random() < 0.35 ? null : random() < 0.6 ? 0 : 1 + below(size - 1);
  const model = new Model(trust, start, size, bad, fault, checkSlots);
  const honest = model.honest();
  let loser = below(size);
  let changeAt = 12 + below(30);

  for (let step = 0; step < 110; step++) {
    const seat = pick(honest)!;
    const state = model.states[seat]!;
    const crash =
      random() < 0.9 ? 'none' : random() < 0.5 ? 'before-store' : 'before-sign';
    const epoch = model.openings.length + 1;
    const authority = model.authority(epoch);
    // Change members in a second phase. Every step stays random, but the useful one is likely.
    if (step >= changeAt && seat !== loser && random() < 0.7) {
      await recover(seat, crash);
      if (bad !== null && random() < 0.15) await deviate(bad);
      continue;
    }
    const action = random();
    if (action < 0.16) {
      if (authority === bad) await deviate(authority);
      else
        await model.offer(
          authority,
          random() < 0.03 ? below(size) : null,
          crash,
        );
    } else if (action < 0.66) {
      // Prefer recent messages so that matches advance, but old ones stay deliverable.
      const recent = <T>(items: readonly T[]) =>
        random() < 0.7
          ? items.at(-1 - below(Math.min(2, items.length)))
          : pick(items);
      const pools: (WireMessage | undefined)[] = [
        recent(model.proposals)?.message,
        recent(model.proposals)?.message,
        recent(model.voteCertificates()),
        recent(model.voteCertificates()),
        recent(model.grants),
        recent(model.openings),
        recent([...model.entries.values()])?.message,
      ];
      const message = pick(pools.filter((item) => item !== undefined));
      if (message) await model.deliver(seat, message, crash);
    } else if (action < 0.7) {
      await model.flush(seat);
    } else if (action < 0.76 && step > 15) {
      await model.handle(seat, { kind: 'pause', absent: loser }, crash);
    } else if (action < 0.8) {
      await model.handle(seat, { kind: 'removal-window', seat: loser }, crash);
    } else if (action < 0.82) {
      await model.handle(seat, { kind: 'reconnect', seat: loser }, crash);
    } else if (action < 0.88) {
      await model.handle(seat, { kind: 'consent' }, crash);
    } else if (action < 0.92) {
      await model.grant();
      if (model.grants.length > model.openings.length && random() < 0.1)
        loser = pick(model.members(model.grants.length + 1))!;
    } else if (action < 0.97) {
      await model.handle(seat, { kind: 'choose-base' }, crash);
    } else if (bad !== null) {
      await deviate(bad);
    }
    if (bad !== null && random() < 0.12) await deviate(bad);
    if (state.epochs.length > 1 && random() < 0.02)
      loser = pick(state.epochs.at(-1)!.members)!;
  }
  for (const seat of honest) {
    const state = model.states[seat]!;
    tally.commits += state.history.length;
    tally.changes += state.epochs.length - 1;
    tally.clashes += state.endReason === 'clash' ? 1 : 0;
    tally.results += state.result ? 1 : 0;
  }

  async function recover(
    seat: number,
    crash: 'none' | 'before-store' | 'before-sign',
  ): Promise<void> {
    const state = model.states[seat]!;
    const grant = model.grants.at(-1);
    const opening = model.openings.at(-1);
    const epoch = state.epochs.at(-1)!.number;
    if (state.phase === 'playing') {
      if (opening && opening.epoch === epoch) {
        // This seat is through. Play on, and later maybe lose another member.
        if (random() < 0.05 && state.epochs.at(-1)!.members.length > 2) {
          loser = pick(state.epochs.at(-1)!.members)!;
          changeAt = 0;
        } else changeAt = Math.max(changeAt, Math.min(105, changeAt + 8));
        return;
      }
      return model.handle(seat, { kind: 'pause', absent: loser }, crash);
    }
    if (state.phase === 'paused') {
      const extra = state.absent.find((item) => item !== state.removable);
      if (state.removable !== null && extra !== undefined)
        return model.handle(seat, { kind: 'reconnect', seat: extra }, crash);
      if (state.removable === null)
        return model.handle(
          seat,
          { kind: 'removal-window', seat: loser },
          crash,
        );
      if (!state.consent) return model.handle(seat, { kind: 'consent' }, crash);
      await model.grant();
      if (grant) await model.deliver(seat, grant, crash);
      return;
    }
    if (state.phase !== 'recovering') return;
    if (opening && opening.epoch > epoch && random() < 0.6)
      return model.deliver(seat, opening, crash);
    if (state.localBase) return model.flush(seat);
    const choice = random();
    const entry = pick([...model.entries.values()]);
    const certificate = pick(model.voteCertificates());
    if (choice < 0.35 && entry)
      return model.deliver(seat, entry.message, crash);
    if (choice < 0.6 && certificate)
      return model.deliver(seat, certificate, crash);
    return model.handle(seat, { kind: 'choose-base' }, crash);
  }

  /** Signs anything its own key allows, with no memory and no rules. */
  async function deviate(seat: number): Promise<void> {
    const epochs = model.openings.length + 1;
    const epoch = 1 + below(epochs);
    const scope = { room: trust.room, start: start.id, epoch, seat };
    const root = { revision: 0, hash: start.id };
    const tips = [root, ...[...model.entries.values()].map(({ tip }) => tip)];
    const kind = random();
    if (kind < 0.35 && model.authority(epoch) === seat) {
      // Conflicting entries on any proven tip, also in an epoch that is already over.
      const provable = tips.filter((tip) => model.proven(tip));
      const tip = random() < 0.8 ? provable.at(-1) : pick(provable);
      if (tip)
        await model.publish(
          seat,
          model.body(tip, epoch, seat, random() < 0.05 ? seat : null),
          false,
        );
    } else if (kind < 0.7) {
      const tip =
        random() < 0.7
          ? tips.at(-1 - below(Math.min(2, tips.length)))
          : pick(tips);
      if (tip && tip.revision > 0)
        await model.publish(seat, { kind: 'VOTE', ...scope, tip }, false);
    } else if (kind < 0.85) {
      const tip = random() < 0.7 ? tips.at(-1)! : pick(tips)!;
      if (loser !== seat)
        await model.publish(
          seat,
          { kind: 'CONSENT', ...scope, epoch: epochs, removed: loser, tip },
          false,
        );
    } else {
      const grant = model.grants.at(-1);
      const other = model.bases.at(-1);
      if (grant?.grant.body.members.includes(seat) && other)
        await model.publish(seat, { ...other.body, seat }, false);
    }
  }
}

/** Runs seeds `first` to `first + runs - 1`. A failure names its seed. */
export async function campaign(
  fault: Fault,
  information: 'open' | 'hidden',
  first: number,
  runs: number,
  checkSlots = true,
): Promise<Tally & { failures: string[] }> {
  const tally = { commits: 0, changes: 0, clashes: 0, results: 0 };
  const failures: string[] = [];
  for (let seed = first; seed < first + runs; seed++) {
    try {
      await run(seed, fault, information, tally, checkSlots);
    } catch (error) {
      failures.push('seed ' + seed + ': ' + (error as Error).message);
      if (fault !== 'none' || failures.length > 4) break;
    }
  }
  return { ...tally, failures };
}

/** Samples replayable network schedules and shrinks a failing schedule's seed. */
export async function fastCheckCampaign(
  information: 'open' | 'hidden',
  seed: number,
): Promise<Tally> {
  const tally: Tally = { commits: 0, changes: 0, clashes: 0, results: 0 };
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 1, max: 0xffff_ffff }), (schedule) =>
      run(schedule, 'none', information, tally, true),
    ),
    { seed, numRuns: 1_000 },
  );
  return tally;
}
