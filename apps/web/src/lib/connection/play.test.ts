import { get, writable } from 'svelte/store';
import { expect, test, vi } from 'vitest';

vi.mock('../router/router', () => {
  const route = writable({ current: { path: '/play/checkers' } });
  return {
    router: {
      subscribe: route.subscribe,
      navigate: (path: string) => route.set({ current: { path } }),
    },
  };
});

vi.mock('../preferences/preferences', () => ({
  preferences: writable({ nickname: 'A' }),
}));

vi.mock('./store', () => ({ onlineRuntime: vi.fn() }));

import { router } from '../router/router';
import { createRoom, joinRoom } from './play';
import { onlineRuntime } from './store';

test('an abandoned create frees its room before another entry', async () => {
  const created = Promise.withResolvers<void>();
  const creating = Promise.withResolvers<void>();
  let room: string | null = null;
  const leave = vi.fn(async () => {
    room = null;
  });
  const joinByCode = vi.fn(async () => {
    expect(room).toBeNull();
    room = 'SECOND';
  });
  vi.mocked(onlineRuntime).mockResolvedValue({
    getSnapshot: () => ({ room: room ? { room } : null }),
    createRoom: async () => {
      creating.resolve();
      await created.promise;
      room = 'FIRST';
    },
    joinByCode,
    leave,
  } as unknown as Awaited<ReturnType<typeof onlineRuntime>>);

  const first = createRoom('checkers');
  await creating.promise;
  router.navigate('/room/ABCD2345');
  const next = joinRoom({ code: 'ABCD2345', playerName: 'B' });
  created.resolve();
  await Promise.all([first, next]);

  expect(leave).toHaveBeenCalledOnce();
  expect(joinByCode).toHaveBeenCalledOnce();
  expect(get(router).current).toEqual({ path: '/room/SECOND' });
});
