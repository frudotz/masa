import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, roomService } from './service';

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
