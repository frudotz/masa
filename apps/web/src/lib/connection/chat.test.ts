import { get } from 'svelte/store';
import { expect, test } from 'vitest';
import { chat, receive } from './chat';
import { preferences } from '../preferences/preferences';

test('chat is bounded, local to a visit and optional', () => {
  const line = { seat: 1, name: 'Ada', text: 'hello' };
  for (let i = 0; i < 120; i++) receive({ ...line, text: String(i) });
  expect(get(chat.lines)).toHaveLength(100);
  expect(get(chat.lines)[0]?.text).toBe('20');
  chat.muted.set([1]);
  chat.unread.set(false);
  receive(line);
  expect(get(chat.unread)).toBe(false);
  receive(null);
  expect(get(chat.lines)).toEqual([]);
  expect(get(chat.muted)).toEqual([]);
  receive(line);
  expect(get(chat.unread)).toBe(true);
  preferences.setChatEnabled(false);
  receive(line);
  expect(get(chat.lines)).toEqual([]);
  expect(get(chat.unread)).toBe(false);
  preferences.setChatEnabled(true);
});
