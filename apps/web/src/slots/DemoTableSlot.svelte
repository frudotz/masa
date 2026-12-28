<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Card, NoticeBanner } from '@masa/ui/components';
  import type { DomKeyboardEvent } from '@masa/ui';
  import type { GameSlotProps } from '../catalog/games';
  import { focusElementById } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  let {
    gameId,
    gameTitle,
    seats,
    disabled = false,
    onFinish,
  }: GameSlotProps = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const COORDS = [
    'A1',
    'B1',
    'C1',
    'A2',
    'B2',
    'C2',
    'A3',
    'B3',
    'C3',
  ] as const;
  const TARGET_MOVES = 3;

  let board = $state<(string | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  let focusedIndex = $state(0);
  let moveCount = $state(0);
  let lastAnnouncement = $state('');

  const primarySeat = $derived(
    seats.find((seat) => seat.isLocal) ??
      seats[0] ?? {
        id: 'seat-local',
        name: 'Oyuncu',
        isLocal: true,
        role: 'host' as const,
      },
  );
  const rivalSeat = $derived(
    seats.find((seat) => seat.id !== primarySeat.id) ?? {
      id: 'seat-bot',
      name: 'Masa Bot 1',
      isLocal: false,
      role: 'bot' as const,
    },
  );

  function claimSquare(index: number): void {
    if (disabled) return;
    if (board[index] !== null) return;

    const next = [...board];
    next[index] = primarySeat.id;
    let nextMoves = moveCount + 1;

    // Demo opponent picks first remaining empty square.
    const rivalCell = next.findIndex((cell) => cell === null);
    if (rivalCell !== -1 && nextMoves < TARGET_MOVES) {
      next[rivalCell] = rivalSeat.id;
    }

    board = next;
    moveCount = nextMoves;
    const coord = COORDS[index] ?? 'A1';
    lastAnnouncement = t('tableDemoSlotLastMove', {
      player: primarySeat.name,
      coord,
    });

    if (nextMoves >= TARGET_MOVES) {
      finishNow();
    }
  }

  function finishNow(): void {
    const scores: Record<string, number> = {};
    for (const seat of seats) {
      scores[seat.id] =
        seat.id === primarySeat.id ? Math.max(moveCount, 1) * 10 : 10;
    }
    if (Object.keys(scores).length === 0) {
      scores[primarySeat.id] = 30;
      scores[rivalSeat.id] = 10;
    }
    onFinish(primarySeat.id, scores);
  }

  function moveFocus(nextIndex: number): void {
    focusedIndex = nextIndex;
    focusElementById(`demo-cell-${gameId}-${nextIndex}`);
  }

  function handleCellKeydown(event: DomKeyboardEvent, index: number): void {
    const row = Math.floor(index / 3);
    const col = index % 3;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveFocus(row * 3 + ((col + 1) % 3));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveFocus(row * 3 + ((col + 2) % 3));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(((row + 1) % 3) * 3 + col);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(((row + 2) % 3) * 3 + col);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(row * 3);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(row * 3 + 2);
    }
  }

  function cellAriaLabel(index: number): string {
    const coord = COORDS[index] ?? 'A1';
    const owner = board[index];
    if (!owner) {
      return t('tableDemoSlotCellLabel', {
        coord,
        state: t('tableDemoSlotCellEmpty'),
      });
    }
    const ownerName =
      owner === primarySeat.id ? primarySeat.name : rivalSeat.name;
    return t('tableDemoSlotCellLabel', {
      coord,
      state: t('tableDemoSlotCellClaimed', { player: ownerName }),
    });
  }
</script>

<Card testId="lazy-game-slot">
  <div class="slot-stack">
    <div class="slot-header">
      <div>
        <h2 class="slot-heading">{gameTitle}</h2>
        <p class="muted slot-sub">{t('tableDemoSlotHeading')}</p>
      </div>
      <span class="slot-counter mono" data-testid="demo-move-count">
        {t('tableDemoSlotMoveCount', {
          count: moveCount,
          target: TARGET_MOVES,
        })}
      </span>
    </div>

    <NoticeBanner tone="demo">
      {t('tableDemoSlotHint')}
    </NoticeBanner>

    <div
      class="demo-board"
      role="group"
      aria-label={t('tableDemoSlotBoardLabel')}
      data-testid="demo-board"
    >
      {#each COORDS as coord, index (coord)}
        <button
          id={`demo-cell-${gameId}-${index}`}
          type="button"
          class={[
            'demo-cell',
            board[index] === primarySeat.id ? 'demo-cell-primary' : '',
            board[index] === rivalSeat.id ? 'demo-cell-rival' : '',
          ]}
          tabindex={focusedIndex === index ? 0 : -1}
          {disabled}
          aria-label={cellAriaLabel(index)}
          data-coord={coord}
          onclick={() => claimSquare(index)}
          onkeydown={(event) => handleCellKeydown(event, index)}
        >
          <span class="cell-coord mono" aria-hidden="true">{coord}</span>
          {#if board[index] === primarySeat.id}
            <svg
              viewBox="0 0 28 28"
              width="28"
              height="28"
              aria-hidden="true"
              data-token="primary"
            >
              <circle cx="14" cy="14" r="10" fill="currentColor" />
            </svg>
          {:else if board[index] === rivalSeat.id}
            <svg
              viewBox="0 0 28 28"
              width="28"
              height="28"
              aria-hidden="true"
              data-token="rival"
            >
              <polygon points="14,3 25,14 14,25 3,14" fill="currentColor" />
            </svg>
          {/if}
        </button>
      {/each}
    </div>

    <p class="slot-live" aria-live="polite" data-testid="demo-slot-live">
      {lastAnnouncement}
    </p>

    <div class="slot-actions">
      <Button
        variant="primary"
        {disabled}
        testId="complete-preview-match-btn"
        onclick={finishNow}
      >
        {t('tableDemoSlotCompleteMatch')}
      </Button>
    </div>
  </div>
</Card>

<style>
  .slot-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .slot-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .slot-heading {
    font-size: 1.2rem;
  }

  .slot-sub {
    font-size: 0.875rem;
  }

  .slot-counter {
    font-size: 0.85rem;
    padding: 0.25rem 0.55rem;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
  }

  .demo-board {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
    width: min(20rem, 100%);
    margin-inline: auto;
  }

  .demo-cell {
    position: relative;
    aspect-ratio: 1 / 1;
    min-height: 64px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition:
      background-color var(--motion-duration) var(--motion-ease),
      border-color var(--motion-duration) var(--motion-ease);
  }

  .demo-cell:hover:not(:disabled) {
    border-color: var(--accent-primary);
  }

  .demo-cell:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .demo-cell-primary {
    border-color: var(--seat-amber);
    color: var(--seat-amber);
  }

  .demo-cell-rival {
    border-color: var(--seat-teal);
    color: var(--seat-teal);
  }

  .cell-coord {
    position: absolute;
    top: 0.3rem;
    left: 0.4rem;
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .slot-live {
    min-height: 1.4rem;
    font-size: 0.875rem;
    color: var(--text-secondary);
    text-align: center;
  }

  .slot-actions {
    display: flex;
    justify-content: center;
  }
</style>
