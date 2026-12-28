import { expect, test } from 'vitest';
import { campaign } from './epoch-campaign.test-helper';

test('J6 a hidden-information match never changes its dealer', async () => {
  const outcome = await campaign('none', 'hidden', 1, 1_000);
  expect(outcome.failures).toEqual([]);
  expect(outcome.changes).toBe(0);
  expect(outcome.commits).toBeGreaterThan(500);
}, 120_000);

test.each(['lost-vote', 'no-freeze', 'forget-base'] as const)(
  'the model catches the broken variant %s',
  async (fault) => {
    const outcome = await campaign(fault, 'open', 1, 1_000);
    console.log(fault, outcome.failures);
    expect(outcome.failures).toHaveLength(1);
  },
  120_000,
);

// The other two faults never get this far: the reducer ends the match as `store-lost`,
// and a forgotten base cannot complete a second certificate with an honest seat in it.
test('the history oracle alone catches a lost vote', async () => {
  const outcome = await campaign('lost-vote', 'open', 1, 1_000, false);
  expect(outcome.failures[0]).toMatch(/J[34] /);
}, 120_000);
