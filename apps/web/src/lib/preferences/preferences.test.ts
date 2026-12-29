import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createPreferencesStorage } from './storage';

const stored = {
  locale: 'en',
  reducedMotion: false,
  soundEnabled: true,
  allowRelayFallback: true,
  relayOnly: true,
  named: true,
  chatEnabled: false,
  nickname: 'Ada',
} as const;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('window', {});
  await createPreferencesStorage().write(stored);
});
afterEach(() => vi.unstubAllGlobals());

const load = () => import('./preferences');
const saved = () => createPreferencesStorage().read();

test('a change before the stored choices are read changes nothing else', async () => {
  const { preferences, preferencesReady } = await load();
  preferences.setNickname('Derya');
  preferences.setLocale('tr');
  await preferencesReady;
  const wanted = { ...stored, nickname: 'Derya', locale: 'tr' };
  expect(preferences.getSnapshot()).toMatchObject(wanted);
  await vi.waitFor(async () => expect(await saved()).toEqual(wanted));
});

test('a change after that is kept as well', async () => {
  const { preferences, preferencesReady } = await load();
  await preferencesReady;
  expect(preferences.getSnapshot()).toMatchObject(stored);
  preferences.setSoundEnabled(false);
  const wanted = { ...stored, soundEnabled: false };
  await vi.waitFor(async () => expect(await saved()).toEqual(wanted));
});

test('a reset before the stored choices are read stays one', async () => {
  const { preferences, preferencesReady } = await load();
  preferences.reset();
  preferences.setNickname('Derya');
  await preferencesReady;
  expect(preferences.getSnapshot()).toMatchObject({
    nickname: 'Derya',
    relayOnly: false,
    chatEnabled: true,
  });
  await vi.waitFor(async () =>
    expect(await saved()).toMatchObject({
      nickname: 'Derya',
      relayOnly: false,
    }),
  );
});
