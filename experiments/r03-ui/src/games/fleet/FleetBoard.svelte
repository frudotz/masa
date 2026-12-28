<script lang="ts">
  import { preferences } from '../../lib/preferences.svelte.ts';
  import { t } from '../../lib/i18n.ts';
  import type { GameModuleProps } from '../manifests.ts';

  const FILES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
  function sectorCoord(index: number): string {
    return `${FILES[index % 8] ?? 'A'}${8 - Math.floor(index / 8)}`;
  }

  let { roomCode, mode }: GameModuleProps = $props();

  // Deterministic placeholder fleet positions for Phase 0 UI lazy-chunk PoC
  const TARGET_SECTORS = new Set<number>([9, 10, 11, 28, 36, 44, 53, 54]);

  let probed = $state<Record<number, 'hit' | 'miss'>>({});
  let armedIndex = $state<number | null>(null);
  let focusedIndex = $state<number>(0);
  let liveAnnouncement = $state<string>('');
  let buttonEls: Array<HTMLButtonElement | undefined> = [];

  const probeCount = $derived(Object.keys(probed).length);
  const hitCount = $derived(Object.values(probed).filter((v) => v === 'hit').length);

  function selectSector(index: number): void {
    focusedIndex = index;
    if (probed[index]) return;
    if (armedIndex === index) {
      armedIndex = null;
      liveAnnouncement = t(preferences.locale, 'gameAnnounceCancelled');
      return;
    }
    armedIndex = index;
    liveAnnouncement = t(preferences.locale, 'fleetAnnounceSelected', {
      coord: sectorCoord(index)
    });
  }

  function confirmProbe(): void {
    if (armedIndex === null) return;
    const target = armedIndex;
    const isHit = TARGET_SECTORS.has(target);
    probed = { ...probed, [target]: isHit ? 'hit' : 'miss' };
    armedIndex = null;
    const coord = sectorCoord(target);
    const nextHits = Object.values(probed).filter((v) => v === 'hit').length;
    if (nextHits === TARGET_SECTORS.size) {
      liveAnnouncement = t(preferences.locale, 'fleetCleared', {
        probes: Object.keys(probed).length
      });
    } else {
      liveAnnouncement = t(preferences.locale, isHit ? 'fleetHit' : 'fleetMiss', { coord });
    }
  }

  function reset(): void {
    probed = {};
    armedIndex = null;
    focusedIndex = 0;
    liveAnnouncement = t(preferences.locale, 'gameResetBoard');
  }

  function handleKeyDown(event: KeyboardEvent, index: number): void {
    const row = Math.floor(index / 8);
    const col = index % 8;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = row * 8 + Math.min(7, col + 1);
    else if (event.key === 'ArrowLeft') next = row * 8 + Math.max(0, col - 1);
    else if (event.key === 'ArrowDown') next = Math.min(7, row + 1) * 8 + col;
    else if (event.key === 'ArrowUp') next = Math.max(0, row - 1) * 8 + col;
    else if (event.key === 'Escape' && armedIndex !== null) {
      event.preventDefault();
      armedIndex = null;
      liveAnnouncement = t(preferences.locale, 'gameAnnounceCancelled');
      return;
    }
    if (next !== null) {
      event.preventDefault();
      focusedIndex = next;
      buttonEls[next]?.focus();
    }
  }
</script>

<div class="fleet-layout" data-game-module="fleet" data-mode={mode} data-room={roomCode ?? ''}>
  <div class="fleet-column">
    <div class="status-bar">
      <span>{t(preferences.locale, 'fleetTitle')}</span>
      <span class="mono muted">
        {t(preferences.locale, 'fleetStatus', {
          probes: probeCount,
          hits: hitCount,
          total: TARGET_SECTORS.size
        })}
      </span>
    </div>

    <div class="fleet-grid" role="group" aria-label={t(preferences.locale, 'fleetTitle')}>
      {#each Array.from({ length: 64 }, (_, i) => i) as index (index)}
        <button
          bind:this={buttonEls[index]}
          type="button"
          class={[
            'sector',
            armedIndex === index && 'sector-armed',
            probed[index] === 'hit' && 'sector-hit',
            probed[index] === 'miss' && 'sector-miss'
          ]}
          tabindex={index === focusedIndex ? 0 : -1}
          aria-label={`${sectorCoord(index)}, ${probed[index] ?? (armedIndex === index ? 'armed' : 'unprobed')}`}
          onclick={() => selectSector(index)}
          onkeydown={(e) => handleKeyDown(e, index)}
        >
          {#if probed[index] === 'hit'}
            <svg viewBox="0 0 24 24" class="mark-svg" aria-hidden="true">
              <line x1="5" y1="5" x2="19" y2="19" stroke="var(--accent-primary)" stroke-width="2.5" />
              <line x1="19" y1="5" x2="5" y2="19" stroke="var(--accent-primary)" stroke-width="2.5" />
            </svg>
          {:else if probed[index] === 'miss'}
            <svg viewBox="0 0 24 24" class="mark-svg" aria-hidden="true">
              <circle cx="12" cy="12" r="4" fill="none" stroke="var(--text-secondary)" stroke-width="2" />
            </svg>
          {:else if armedIndex === index}
            <svg viewBox="0 0 24 24" class="mark-svg" aria-hidden="true">
              <polygon points="12,4 20,12 12,20 4,12" fill="none" stroke="var(--accent-secondary)" stroke-width="2" />
            </svg>
          {/if}
        </button>
      {/each}
    </div>

    <div class="live-box" role="status" aria-live="polite" aria-atomic="true">
      {liveAnnouncement || t(preferences.locale, 'fleetInstruction')}
    </div>
  </div>

  <div class="panel controls-panel">
    <button
      type="button"
      class="btn btn-primary"
      disabled={armedIndex === null}
      onclick={confirmProbe}
    >
      {t(preferences.locale, 'fleetConfirmProbe')}
    </button>
    <button
      type="button"
      class="btn"
      disabled={armedIndex === null}
      onclick={() => {
        armedIndex = null;
        liveAnnouncement = t(preferences.locale, 'gameAnnounceCancelled');
      }}
    >
      {t(preferences.locale, 'gameCancelSelection')}
    </button>
    <button type="button" class="btn btn-ghost" onclick={reset}>
      {t(preferences.locale, 'gameResetBoard')}
    </button>
  </div>
</div>

<style>
  .fleet-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }

  @media (min-width: 900px) {
    .fleet-layout {
      grid-template-columns: minmax(0, 480px) minmax(220px, 1fr);
      gap: 1.5rem;
    }
  }

  .fleet-column {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    max-width: 480px;
    width: 100%;
  }

  .status-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.625rem 0.75rem;
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
  }

  .fleet-grid {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-rows: repeat(8, minmax(0, 1fr));
    width: 100%;
    aspect-ratio: 1 / 1;
    border: 1px solid var(--border-strong);
    background-color: var(--border-subtle);
    gap: 1px;
  }

  .sector {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background-color: var(--bg-board-dark);
    cursor: pointer;
    min-width: 0;
    min-height: 0;
  }

  .sector-armed {
    background-color: var(--bg-board-valid);
    box-shadow: inset 0 0 0 2px var(--accent-secondary);
  }

  .sector-hit {
    background-color: var(--bg-board-selected);
  }

  .mark-svg {
    width: 68%;
    height: 68%;
    display: block;
  }

  .live-box {
    font-size: 0.875rem;
    color: var(--text-secondary);
    padding: 0.5rem 0.75rem;
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
  }

  .controls-panel {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
