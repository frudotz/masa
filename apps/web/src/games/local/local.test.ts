import type { CardView, CardViewEvent } from '@masa/game-color-cards';
import type { FleetView } from '@masa/game-fleet';
import { describe, expect, it, vi } from 'vitest';
import type { MatchFrame } from '../feed';
import { startLocal } from './index';

interface Ending {
  readonly end: { readonly reason: string } | null;
}

/** Lets a bot play every seat but one, and answers for that seat with the first legal action. */
async function finish(
  gameId: string,
  players: number,
  choose: (view: never) => Promise<unknown>,
): Promise<{ view: Ending; revision: number }> {
  const feed = await startLocal(gameId, { players, seat: 0, pace: 0 });
  return new Promise((done, fail) => {
    feed.subscribe((frame: MatchFrame) => {
      const revision = frame.events.at(-1)?.revision ?? 0;
      const view = frame.view as Ending & { turn: number };
      queueMicrotask(async () => {
        feed.shown(revision);
        if (view.end) {
          feed.stop();
          done({ view, revision });
        } else if (view.turn === frame.seat) {
          const result = await feed.act(await choose(frame.view as never));
          if (!result.ok) fail(new Error(result.code));
        }
      });
    });
  });
}

/** Varied but repeatable. */
const pick = () => {
  let step = 0;
  return <T>(items: readonly T[]): T => items[(step++ * 7 + 3) % items.length]!;
};

describe('matches on this device', () => {
  it.each([
    ['race-board', 2],
    ['race-board', 4],
    ['checkers', 2],
    ['chess', 2],
  ])('%s for %i runs to a legal end', async (gameId, players) => {
    const rules = {
      'race-board': () => import('@masa/game-race-board'),
      checkers: () => import('@masa/game-checkers'),
      chess: () => import('@masa/game-chess'),
    }[gameId]!;
    const next = pick();
    const { view, revision } = await finish(gameId, players, async (now) => {
      const { legalActions } = (await rules()) as unknown as {
        legalActions: (view: never) => readonly { type: string }[];
      };
      const actions = legalActions(now);
      const moves = actions.filter(({ type }) =>
        ['move', 'roll', 'pass'].includes(type),
      );
      return next(moves.length > 0 ? moves : actions);
    });
    expect(view.end).not.toBeNull();
    expect(revision).toBeGreaterThan(5);
  });

  it('refuses a move out of turn and tells why', async () => {
    const feed = await startLocal('checkers', {
      players: 2,
      seat: 1,
      pace: 1e6,
    });
    const answer = await feed.act({ type: 'move', path: [48, 40] });
    feed.stop();
    expect(answer.ok).toBe(false);
    expect(await feed.act({ type: 'resign' })).toEqual({
      ok: false,
      code: 'match-ended',
    });
  });

  it('gives the turn to the next person when the device is shared', async () => {
    const feed = await startLocal('checkers', {
      players: 2,
      seat: 'shared',
      pace: 0,
    });
    const seats: (number | null)[] = [];
    feed.subscribe(({ seat }) => seats.push(seat));
    expect(await feed.act({ type: 'move', path: [16, 24] })).toEqual({
      ok: true,
    });
    feed.stop();
    expect(seats).toEqual([0, 1]);
  });

  it.each([2, 4, 6])(
    'colour cards for %i end, and nobody sees the cards of others',
    async (players) => {
      const { cards, chooseAction, colorCards } =
        await import('@masa/game-color-cards');
      const feed = await startLocal('color-cards', {
        players,
        seat: 0,
        pace: 0,
      });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let frame: MatchFrame | undefined;
      feed.subscribe((next) => (frame = next));
      const view = () => frame!.view as CardView;
      for (let step = 0; step < 4000 && !view().table.end; step++) {
        const { hand, table } = view();
        expect(hand).toHaveLength(table.sizes[0]!);
        const last = frame!.events.at(-1);
        const event = last?.event as CardViewEvent | undefined;
        if (event && event.recipient !== 0) expect(event.drawn).toEqual([]);
        feed.shown(last?.revision ?? 0);
        const action = chooseAction(view());
        if (action) expect(await feed.act(action)).toEqual({ ok: true });
        else await vi.advanceTimersByTimeAsync(3000);
      }
      feed.stop();
      vi.useRealTimers();
      expect(cards).toHaveLength(108);
      expect(colorCards.result(view() as never)).not.toBeNull();
    },
  );

  it('fleet ends with a check, and the ships of the other one stay secret until then', async () => {
    const { chooseAction, duty, matchOf } = await import('@masa/game-fleet');
    const feed = await startLocal('fleet', { players: 2, seat: 0, pace: 0 });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let frame: MatchFrame | undefined;
    feed.subscribe((next) => (frame = next));
    const view = () => frame!.view as FleetView;
    for (let step = 0; step < 4000 && !view().verdict; step++) {
      const { phase, seats } = duty(matchOf(view()));
      if (phase !== 'opening') expect(view().openings).toEqual([null, null]);
      feed.shown(frame!.events.at(-1)?.revision ?? 0);
      const intent =
        phase === 'placing' && seats.includes(0)
          ? { type: 'place' }
          : chooseAction(view(), view().players[0]!);
      if (intent) expect(await feed.act(intent)).toEqual({ ok: true });
      // Hashing runs outside the fake clock.
      else {
        await vi.advanceTimersByTimeAsync(1000);
        await new Promise((done) => setImmediate(done));
      }
    }
    feed.stop();
    vi.useRealTimers();
    expect(view().verdict).toMatchObject({ status: 'confirmed', faults: [] });
    expect(view().openings.every((opening) => opening?.matches)).toBe(true);
  });
});
