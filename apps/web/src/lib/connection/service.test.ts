import { describe, expect, it, vi } from 'vitest';
import { contentSecurityPolicy, roomFetch, roomService } from './service';

describe('the address of the room service', () => {
  it('accepts an https origin and a loopback one for tests', () => {
    expect(roomService('https://rooms.example')).toBe('https://rooms.example');
    expect(roomService('https://rooms.example/')).toBe('https://rooms.example');
    expect(roomService('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(roomService('http://localhost:8787')).toBe('http://localhost:8787');
  });

  it('has no default and refuses everything else', () => {
    for (const raw of [
      undefined,
      '',
      'rooms.example',
      'http://rooms.example',
      'ws://127.0.0.1:1',
      'https://rooms.example/v1',
      'https://rooms.example?a=1',
      'https://rooms.example#a',
      'https://user:pass@rooms.example',
      'https://*.example',
      "https://rooms.example; script-src 'unsafe-inline'",
    ])
      expect(roomService(raw), String(raw)).toBeNull();
  });

  it('opens the policy for exactly this origin, over https and wss', () => {
    expect(contentSecurityPolicy('https://rooms.example')).toContain(
      "connect-src 'self' https://rooms.example wss://rooms.example;",
    );
    expect(contentSecurityPolicy(null)).toContain("connect-src 'self';");
  });
});

it('bounds a room request without sending another request', async () => {
  const deadline = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, 'timeout')
    .mockReturnValue(deadline.signal);
  const fetch = vi.fn<typeof globalThis.fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal!.reason),
        );
      }),
  );
  vi.stubGlobal('fetch', fetch);
  try {
    const response = roomFetch('https://rooms.example/v1/create', {
      method: 'POST',
    });
    const rejected = expect(response).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    deadline.abort(new DOMException('Deadline reached', 'TimeoutError'));
    await rejected;
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(fetch).toHaveBeenCalledOnce();
  } finally {
    timeout.mockRestore();
    vi.unstubAllGlobals();
  }
});
