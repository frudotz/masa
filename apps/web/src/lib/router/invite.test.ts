import { describe, expect, test } from 'vitest';
import { buildInviteFragmentUrl, parseInviteFragment } from './invite';

describe('invite fragment parser', () => {
  test('parses valid /j#<roomId>.<secret> fragment and optional game hint', () => {
    expect(parseInviteFragment('#M4SA7K2P.secret12345678')).toEqual({
      roomId: 'M4SA7K2P',
      secret: 'secret12345678',
      gameId: null,
    });

    expect(
      parseInviteFragment('#m4sa7k2p.secret12345678;g=color-cards'),
    ).toEqual({
      roomId: 'M4SA7K2P',
      secret: 'secret12345678',
      gameId: 'color-cards',
    });
  });

  test('rejects malformed, empty, or too-short secrets', () => {
    expect(parseInviteFragment('')).toBeNull();
    expect(parseInviteFragment('#')).toBeNull();
    expect(parseInviteFragment('#M4SA7K2P')).toBeNull();
    expect(parseInviteFragment('#M4SA7K2P.short')).toBeNull();
    expect(parseInviteFragment('#ab.secret12345678')).toBeNull();
    expect(parseInviteFragment('#M4SA7K2P.bad!secret?')).toBeNull();
  });

  test('builds invite URLs with secrets strictly in the fragment, never in the query string', () => {
    const url = buildInviteFragmentUrl({
      origin: 'https://example.test',
      basePath: '/masa/',
      roomId: 'm4sa7k2p',
      secret: 'abc123456789xyz',
      gameId: 'color-cards',
    });
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/masa/j');
    expect(parsed.search).toBe('');
    expect(parsed.hash).toBe('#M4SA7K2P.abc123456789xyz;g=color-cards');
  });
});
