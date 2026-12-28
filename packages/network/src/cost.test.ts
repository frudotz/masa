import { afterAll, beforeAll, expect, test } from 'vitest';
import { startLab } from '../../../workers/signaling/test/lab';
import type { Lab } from '../../../workers/signaling/test/lab';
import { play, playing } from '../test/service';
import type { Player } from '../test/service';
import { STALL } from './match';

let lab: Lab;
beforeAll(async () => {
  lab = await startLab();
});
afterAll(() => lab.stop());

/** ADR-0007 plans with 5 relay messages for a move at a table of 4. `n + 2` is the most allowed. */
test.each([2, 3, 4])('messages of a relayed move, %i seats', async (size) => {
  const players = await playing(lab, size);
  const sent = () => players.flatMap(({ net }) => net.state.sent);
  const counts: number[] = [];
  let largest = 0;
  // The first round also carries the end of the setup. Once every seat has voted, that is over.
  await play(players, size);
  for (let move = 0; move < 2 * size; move++) {
    const before = players.map(({ net }) => net.state.sent.length);
    await play(players, 1);
    const fresh = players.flatMap(({ net }, index) =>
      net.state.sent.slice(before[index]),
    );
    counts.push(fresh.length);
    largest = Math.max(largest, ...fresh.map(Number));
  }
  if (process.env['MEASURE'])
    console.log(`${size} seats: ${counts.join(' ')}, largest ${largest} bytes`);
  // The host's own move needs no ACTION. Everything else costs the same each time.
  const round = [size + 1, ...Array<number>(size - 1).fill(size + 2)];
  expect(counts).toEqual([...round, ...round]);
  // A START certificate and registering are text. A move that costs text would cost signaling.
  const text = sent().filter((item) => typeof item === 'string');
  expect(text).toHaveLength(size + 1);
});

/** What `STALL` adds. A move without a loss never gets that far, as the counts above show. */
test.each([2, 3, 4])('one lost frame of a move, %i seats', async (size) => {
  const players = await playing(lab, size);
  await play(players, size);
  const [host, guest] = players as [Player, Player];
  const total = () =>
    players.reduce((sum, { net }) => sum + net.state.sent.length, 0);
  const extra: number[] = [];
  // The proposal of the host, then the vote of a guest.
  for (const loser of [host, guest]) {
    while (host.toy!.turn !== 0) await play(players, 1);
    const before = total();
    loser.net.state.lose = 1;
    await host.session.act({ type: 'roll' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const revision = host.now.match!.revision;
    for (const { clock } of players) clock.skip(STALL.ms);
    for (const player of players)
      await player.until(
        'the move',
        ({ match }) => match!.revision > revision && !match!.pending,
      );
    await new Promise((resolve) => setTimeout(resolve, 100));
    extra.push(total() - before - (size + 1));
  }
  if (process.env['MEASURE'])
    console.log(
      `${size} seats, more messages after a loss: ${extra.join(' ')}`,
    );
  // One round at most: the host asks each guest, each guest asks the host, and all of them answer.
  const round = 4 * (size - 1) + 1;
  for (const count of extra) expect(count).toBeLessThanOrEqual(round);
});
