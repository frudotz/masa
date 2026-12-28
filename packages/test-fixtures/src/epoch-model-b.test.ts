import { expect, test } from 'vitest';
import { fastCheckCampaign } from './epoch-campaign.test-helper';

test('J1-J4 and J7 hold under loss, reordering, crashes and one cheating seat', async () => {
  const outcome = await fastCheckCampaign('open', 51900);
  console.log('open campaign', JSON.stringify(outcome));
  // The run is only evidence if it really reaches the interesting states.
  expect(outcome.commits).toBeGreaterThan(1_000);
  expect(outcome.changes).toBeGreaterThan(200);
  expect(outcome.clashes).toBeGreaterThan(50);
  expect(outcome.results).toBeGreaterThan(20);
}, 120_000);
