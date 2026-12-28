import { describe, expect, test } from 'vitest';
import { createFakeConnectionAdapter } from './fake-adapter';
import { CONNECTION_MODES } from './types';

describe('fake connection adapter', () => {
  test('marks all snapshots as demo data and supports all 8 connection modes', async () => {
    const adapter = createFakeConnectionAdapter();
    expect(adapter.isDemo).toBe(true);

    const code = await adapter.createRoom({
      gameId: 'color-cards',
      playerName: 'Arda',
    });
    expect(code.length).toBeGreaterThanOrEqual(4);
    expect(adapter.getSnapshot().isDemo).toBe(true);
    expect(adapter.getSnapshot().seats.length).toBe(2);

    for (const mode of CONNECTION_MODES) {
      adapter.simulateMode?.(mode);
      expect(adapter.getSnapshot().mode).toBe(mode);
      expect(adapter.getSnapshot().isDemo).toBe(true);
    }

    adapter.simulateMode?.('quota-exhausted');
    expect(adapter.getSnapshot().quota?.directMatchesStillWork).toBe(true);
    expect(adapter.getSnapshot().quota?.localGamesStillWork).toBe(true);
    expect(adapter.getSnapshot().quota?.botsStillWork).toBe(true);
  });

  test('joinByInvite keeps secret out of snapshot state', async () => {
    const adapter = createFakeConnectionAdapter();
    const secret = 'superSecretToken12345';
    await adapter.joinByInvite({
      roomId: 'M4SA7K2P',
      secret,
      playerName: 'Deniz',
      gameId: 'color-cards',
    });

    const serialized = JSON.stringify(adapter.getSnapshot());
    expect(serialized).not.toContain(secret);
    expect(adapter.getSnapshot().roomCode).toBe('M4SA7K2P');
  });

  test('manual exchange, bot management, and match lifecycle work cleanly', async () => {
    const adapter = createFakeConnectionAdapter();
    await adapter.createRoom({ gameId: 'race-board', playerName: 'Host' });
    adapter.addBot();
    expect(adapter.getSnapshot().seats.length).toBe(3);

    const offer = adapter.createManualOffer();
    expect(offer).toContain('MASA-DEMO-OFFER');
    expect(adapter.acceptManualAnswer('short')).toBe(false);
    expect(adapter.acceptManualAnswer('MASA-DEMO-ANSWER-123')).toBe(true);
    expect(adapter.getSnapshot().manual.step).toBe('connected');

    adapter.startMatch();
    expect(adapter.getSnapshot().matchStatus).toBe('playing');
    adapter.finishMatch('seat-local', { 'seat-local': 3 });
    expect(adapter.getSnapshot().matchStatus).toBe('finished');
    expect(adapter.getSnapshot().lastResult?.winnerSeatId).toBe('seat-local');

    adapter.rematch();
    expect(adapter.getSnapshot().matchStatus).toBe('playing');
    adapter.leaveRoom();
    expect(adapter.getSnapshot().matchStatus).toBe('idle');
    expect(adapter.getSnapshot().roomCode).toBeNull();
  });
});
