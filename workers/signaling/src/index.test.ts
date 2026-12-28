import { expect, test } from 'vitest';
import worker from './index';

test('unimplemented routes return an empty 404 response', async () => {
  const response = worker.fetch();
  expect(response.status).toBe(404);
  expect(await response.text()).toBe('');
});
