<script lang="ts">
  import { GAME_MANIFESTS } from '../games/manifests.ts';
  import { createMockLobbyState, type MockLobbyState } from '../lib/mock-lobby.ts';
  import { preferences } from '../lib/preferences.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { t } from '../lib/i18n.ts';

  let { code }: { readonly code: string } = $props();

  let lobby = $state<MockLobbyState>(createMockLobbyState('K7M2'));
  let copied = $state(false);

  $effect(() => {
    if (lobby.roomCode !== code.toUpperCase()) {
      lobby = createMockLobbyState(code);
      copied = false;
    }
  });

  const selfSeat = $derived(lobby.seats.find((seat) => seat.isSelf));
  const inviteHref = $derived(router.inviteUrl(lobby.roomCode, lobby.demoInviteCapability));

  function toggleSelfReady(): void {
    lobby.seats = lobby.seats.map((seat) =>
      seat.isSelf ? { ...seat, ready: !seat.ready } : seat
    );
  }

  async function copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inviteHref);
    } catch {
      // Clipboard may be unavailable in non-secure contexts
    }
    copied = true;
  }
</script>

<section class="lobby" aria-labelledby="lobby-heading" data-mock-lobby="true">
  <div class="lobby-header">
    <div>
      <h1 id="lobby-heading">{t(preferences.locale, 'lobbyTitle', { code: lobby.roomCode })}</h1>
      <p class="muted notice">{t(preferences.locale, 'lobbyMockNotice')}</p>
    </div>
    <button type="button" class="btn btn-ghost" onclick={() => router.navigate('/')}>
      {t(preferences.locale, 'lobbyBack')}
    </button>
  </div>

  <div class="lobby-grid">
    <div class="panel info-panel">
      <div class="info-row">
        <span class="muted">{t(preferences.locale, 'lobbyCodeLabel')}</span>
        <strong class="mono code-value" data-testid="lobby-room-code">{lobby.roomCode}</strong>
      </div>

      <div class="invite-block">
        <label for="invite-link-input" class="muted">{t(preferences.locale, 'lobbyInviteLabel')}</label>
        <div class="invite-row">
          <input
            id="invite-link-input"
            type="text"
            class="input mono"
            readonly
            value={inviteHref}
            data-testid="invite-link-input"
          />
          <button type="button" class="btn" onclick={copyInvite}>
            {t(preferences.locale, copied ? 'lobbyCopied' : 'lobbyCopyInvite')}
          </button>
        </div>
      </div>

      <p
        class="cap-status muted"
        data-testid="capability-status"
        data-cap-status={router.capability.consumed ? 'consumed' : 'none'}
      >
        {t(
          preferences.locale,
          router.capability.consumed ? 'lobbyCapabilityConsumed' : 'lobbyCapabilityMissing'
        )}
      </p>

      <div class="game-select-block">
        <label for="lobby-game-select" class="muted">{t(preferences.locale, 'lobbyGameLabel')}</label>
        <select id="lobby-game-select" class="select" bind:value={lobby.selectedGameId}>
          {#each GAME_MANIFESTS as manifest (manifest.gameId)}
            <option value={manifest.gameId}>
              {t(preferences.locale, manifest.displayNameKey)}
            </option>
          {/each}
        </select>
      </div>

      <div class="lobby-actions">
        <button
          type="button"
          class="btn"
          onclick={toggleSelfReady}
          data-testid="lobby-ready-btn"
        >
          {t(preferences.locale, selfSeat?.ready ? 'lobbyToggleUnready' : 'lobbyToggleReady')}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          onclick={() => router.navigate(`/play/${lobby.selectedGameId}?room=${lobby.roomCode}&mode=online`)}
          data-testid="lobby-start-btn"
        >
          {t(preferences.locale, 'lobbyStartGame')}
        </button>
      </div>
    </div>

    <div class="panel seats-panel">
      <h2 class="section-heading">{t(preferences.locale, 'lobbySeatsTitle')}</h2>
      <ul class="seat-list">
        {#each lobby.seats as seat (seat.id)}
          <li class="seat-row">
            <div class="seat-identity">
              <svg class="avatar-svg" viewBox="0 0 24 24" aria-hidden="true">
                {#if seat.symbol === 'disc'}
                  <circle cx="12" cy="12" r="8" fill="var(--piece-p1)" />
                {:else if seat.symbol === 'diamond'}
                  <polygon points="12,3 21,12 12,21 3,12" fill="var(--piece-p2)" />
                {:else}
                  <rect
                    x="5"
                    y="5"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="var(--border-strong)"
                    stroke-width="2"
                  />
                {/if}
              </svg>
              <div>
                <div class="seat-name">
                  {seat.name}
                  {#if seat.isHost}
                    <span class="muted">· {t(preferences.locale, 'lobbySeatHost')}</span>
                  {/if}
                </div>
                <div class="muted seat-conn">
                  {t(
                    preferences.locale,
                    seat.connection === 'direct' ? 'lobbyConnDirect' : 'lobbyConnWaiting'
                  )}
                </div>
              </div>
            </div>
            <span class="seat-ready" data-ready={seat.ready ? 'true' : 'false'}>
              {t(preferences.locale, seat.ready ? 'lobbySeatReady' : 'lobbySeatWaiting')}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  </div>
</section>

<style>
  .lobby {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .lobby-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .lobby-header h1 {
    font-size: 1.375rem;
    font-weight: 600;
  }

  .notice {
    font-size: 0.875rem;
    margin-top: 0.25rem;
  }

  .lobby-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }

  @media (min-width: 768px) {
    .lobby-grid {
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
    }
  }

  .info-panel,
  .seats-panel {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .info-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--border-subtle);
  }

  .code-value {
    font-size: 1.125rem;
    letter-spacing: 0.08em;
  }

  .invite-block,
  .game-select-block {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    font-size: 0.875rem;
  }

  .invite-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .invite-row .input {
    flex: 1 1 180px;
  }

  .cap-status {
    font-size: 0.875rem;
    padding: 0.5rem 0.75rem;
    background-color: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
  }

  .lobby-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.25rem;
  }

  .section-heading {
    font-size: 1rem;
    font-weight: 600;
  }

  .seat-list {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }

  .seat-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  .seat-row:last-child {
    border-bottom: 0;
  }

  .seat-identity {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-width: 0;
  }

  .avatar-svg {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
  }

  .seat-name {
    font-size: 0.9375rem;
  }

  .seat-conn,
  .seat-ready {
    font-size: 0.8125rem;
  }

  .seat-ready[data-ready='true'] {
    color: var(--accent-secondary);
    font-weight: 600;
  }
</style>
