<script lang="ts">
  import { preferences } from '../../lib/preferences.svelte.ts';
  import { t } from '../../lib/i18n.ts';
  import type { GameModuleProps } from '../manifests.ts';
  import {
    applyMove,
    createInitialBoard,
    getLegalMovesForSquare,
    indexToCoord,
    isDarkSquare,
    type BoardState,
    type Move,
    type Piece
  } from './engine.ts';

  let { roomCode, mode }: GameModuleProps = $props();

  let board = $state<BoardState>(createInitialBoard());
  let selectedIndex = $state<number | null>(null);
  let focusedIndex = $state<number>(40); // A3 — Player 1 starting piece
  let liveAnnouncement = $state<string>('');
  let announcementSeq = $state<number>(0);

  let buttonEls: Array<HTMLButtonElement | undefined> = [];

  const legalMoves = $derived<ReadonlyArray<Move>>(
    selectedIndex === null ? [] : getLegalMovesForSquare(board, selectedIndex)
  );

  const legalTargetMap = $derived.by(() => {
    const map = new Map<number, Move>();
    for (const move of legalMoves) {
      map.set(move.to, move);
    }
    return map;
  });

  function announce(message: string): void {
    announcementSeq += 1;
    // Slight invisible variation via zero-width space only if identical consecutive announcement
    liveAnnouncement = message === liveAnnouncement ? `${message}\u200B` : message;
  }

  function pieceLabel(piece: Piece): string {
    const loc = preferences.locale;
    if (piece.owner === 1) {
      return piece.king ? t(loc, 'gamePieceP1King') : t(loc, 'gamePieceP1');
    }
    return piece.king ? t(loc, 'gamePieceP2King') : t(loc, 'gamePieceP2');
  }

  function playerLabel(player: 1 | 2): string {
    return t(preferences.locale, player === 1 ? 'gamePlayer1' : 'gamePlayer2');
  }

  function squareAriaLabel(index: number): string {
    const loc = preferences.locale;
    const coord = indexToCoord(index);
    const piece = board.cells[index];
    const parts: string[] = [coord];
    if (piece) {
      parts.push(pieceLabel(piece));
    } else {
      parts.push(t(loc, 'gameSquareEmpty'));
    }
    if (selectedIndex === index) {
      parts.push(t(loc, 'gameSquareSelected'));
    }
    if (legalTargetMap.has(index)) {
      parts.push(t(loc, 'gameSquareValid'));
    }
    return parts.join(', ');
  }

  function cancelSelection(): void {
    if (selectedIndex === null) return;
    selectedIndex = null;
    announce(t(preferences.locale, 'gameAnnounceCancelled'));
  }

  function resetGame(): void {
    board = createInitialBoard();
    selectedIndex = null;
    focusedIndex = 40;
    announce(t(preferences.locale, 'gameResetBoard'));
  }

  function activateSquare(index: number): void {
    focusedIndex = index;
    const loc = preferences.locale;

    if (selectedIndex === index) {
      cancelSelection();
      return;
    }

    const validMove = legalTargetMap.get(index);
    if (validMove && selectedIndex !== null) {
      const movedPiece = board.cells[selectedIndex];
      const fromCoord = indexToCoord(validMove.from);
      const toCoord = indexToCoord(validMove.to);
      board = applyMove(board, validMove);
      selectedIndex = null;
      const nextName = playerLabel(board.turn);
      const pName = movedPiece ? pieceLabel(movedPiece) : '';
      announce(
        t(loc, validMove.captured !== null ? 'gameAnnounceCaptured' : 'gameAnnounceMoved', {
          piece: pName,
          from: fromCoord,
          to: toCoord,
          next: nextName
        })
      );
      return;
    }

    const cellPiece = board.cells[index];
    if (cellPiece && cellPiece.owner === board.turn) {
      const moves = getLegalMovesForSquare(board, index);
      selectedIndex = index;
      announce(
        t(loc, 'gameAnnounceSelected', {
          piece: pieceLabel(cellPiece),
          coord: indexToCoord(index),
          count: moves.length
        })
      );
      return;
    }

    if (selectedIndex !== null) {
      announce(t(loc, 'gameAnnounceInvalid', { coord: indexToCoord(index) }));
    }
  }

  function handleKeyDown(event: KeyboardEvent, index: number): void {
    const row = Math.floor(index / 8);
    const col = index % 8;
    let nextIndex: number | null = null;

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = row * 8 + Math.min(7, col + 1);
        break;
      case 'ArrowLeft':
        nextIndex = row * 8 + Math.max(0, col - 1);
        break;
      case 'ArrowDown':
        nextIndex = Math.min(7, row + 1) * 8 + col;
        break;
      case 'ArrowUp':
        nextIndex = Math.max(0, row - 1) * 8 + col;
        break;
      case 'Home':
        nextIndex = row * 8;
        break;
      case 'End':
        nextIndex = row * 8 + 7;
        break;
      case 'Escape':
        if (selectedIndex !== null) {
          event.preventDefault();
          cancelSelection();
        }
        return;
      default:
        return;
    }

    event.preventDefault();
    focusedIndex = nextIndex;
    buttonEls[nextIndex]?.focus();
  }
</script>

<div class="table-layout" data-game-module="checkers" data-mode={mode} data-room={roomCode ?? ''}>
  <div class="board-column">
    <div class="turn-strip" aria-label={t(preferences.locale, 'gameTurnLabel')}>
      <div class="turn-indicator">
        <span class="muted">{t(preferences.locale, 'gameTurnLabel')}:</span>
        <strong>
          {#if board.winner !== null}
            {t(preferences.locale, 'gameWinner', { player: playerLabel(board.winner) })}
          {:else}
            {playerLabel(board.turn)}
          {/if}
        </strong>
      </div>
      <div class="selected-indicator mono">
        <span class="muted">{t(preferences.locale, 'gameSelectedLabel')}:</span>
        <span>{selectedIndex !== null ? indexToCoord(selectedIndex) : t(preferences.locale, 'gameNone')}</span>
      </div>
    </div>

    <div class="board-frame">
      <div
        class="board-grid"
        role="group"
        aria-label={t(preferences.locale, 'gameCheckersName')}
        data-testid="checkers-board"
      >
        {#each board.cells as cell, index (index)}
          <button
            bind:this={buttonEls[index]}
            type="button"
            class={[
              'cell',
              isDarkSquare(index) ? 'cell-dark' : 'cell-light',
              selectedIndex === index && 'cell-selected',
              legalTargetMap.has(index) && 'cell-valid'
            ]}
            tabindex={index === focusedIndex ? 0 : -1}
            aria-label={squareAriaLabel(index)}
            aria-pressed={selectedIndex === index}
            data-coord={indexToCoord(index)}
            data-index={index}
            data-selected={selectedIndex === index ? 'true' : 'false'}
            data-valid-target={legalTargetMap.has(index) ? 'true' : 'false'}
            onclick={() => activateSquare(index)}
            onkeydown={(e) => handleKeyDown(e, index)}
          >
            {#if cell}
              <svg
                class="piece-svg"
                viewBox="0 0 36 36"
                aria-hidden="true"
                data-piece-owner={cell.owner}
                data-piece-shape={cell.owner === 1 ? 'disc' : 'diamond'}
              >
                {#if cell.owner === 1}
                  <circle
                    cx="18"
                    cy="18"
                    r="13"
                    fill="var(--piece-p1)"
                    stroke="var(--piece-p1-stroke)"
                    stroke-width="2"
                  />
                  {#if cell.king}
                    <polygon
                      points="18,9 21,15 27,15 22,19 24,25 18,21 12,25 14,19 9,15 15,15"
                      fill="var(--piece-p1-stroke)"
                    />
                  {:else}
                    <circle cx="18" cy="18" r="4" fill="var(--piece-p1-stroke)" />
                  {/if}
                {:else}
                  <polygon
                    points="18,4 32,18 18,32 4,18"
                    fill="var(--piece-p2)"
                    stroke="var(--piece-p2-stroke)"
                    stroke-width="2"
                  />
                  {#if cell.king}
                    <rect
                      x="13"
                      y="13"
                      width="10"
                      height="10"
                      fill="none"
                      stroke="var(--piece-p2-stroke)"
                      stroke-width="2"
                    />
                  {:else}
                    <polygon
                      points="18,12 24,18 18,24 12,18"
                      fill="none"
                      stroke="var(--piece-p2-stroke)"
                      stroke-width="2"
                    />
                  {/if}
                {/if}
              </svg>
            {:else if legalTargetMap.has(index)}
              <svg class="target-svg" viewBox="0 0 36 36" aria-hidden="true" data-marker="valid-move">
                <circle
                  cx="18"
                  cy="18"
                  r="10"
                  fill="none"
                  stroke="var(--text-primary)"
                  stroke-width="2"
                  stroke-dasharray="4 3"
                />
                <circle cx="18" cy="18" r="3.5" fill="var(--text-primary)" />
              </svg>
            {/if}
          </button>
        {/each}
      </div>

      <div class="coords-ranks" aria-hidden="true">
        {#each [8, 7, 6, 5, 4, 3, 2, 1] as rank (rank)}
          <span>{rank}</span>
        {/each}
      </div>
      <div class="coords-files" aria-hidden="true">
        {#each ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as file (file)}
          <span>{file}</span>
        {/each}
      </div>
    </div>

    <div
      class="live-status"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="board-live-region"
      data-seq={announcementSeq}
    >
      {liveAnnouncement || t(preferences.locale, 'gameBoardHelp')}
    </div>
  </div>

  <aside class="side-panel panel">
    <div class="controls">
      <button
        type="button"
        class="btn"
        disabled={selectedIndex === null}
        onclick={cancelSelection}
        data-testid="cancel-selection-btn"
      >
        {t(preferences.locale, 'gameCancelSelection')}
      </button>
      <button type="button" class="btn btn-ghost" onclick={resetGame} data-testid="reset-board-btn">
        {t(preferences.locale, 'gameResetBoard')}
      </button>
    </div>

    <div class="moves-section">
      <h2 class="section-heading">{t(preferences.locale, 'gameMovesTitle')}</h2>
      {#if board.moves.length === 0}
        <p class="muted">{t(preferences.locale, 'gameNoMoves')}</p>
      {:else}
        <ol class="move-list mono">
          {#each board.moves as entry, i (i)}
            <li>
              <span>{i + 1}.</span>
              <span>P{entry.player}</span>
              <span>{indexToCoord(entry.from)}{entry.captured ? '×' : '→'}{indexToCoord(entry.to)}</span>
            </li>
          {/each}
        </ol>
      {/if}
    </div>
  </aside>
</div>

<style>
  .table-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }

  @media (min-width: 900px) {
    .table-layout {
      grid-template-columns: minmax(0, 480px) minmax(240px, 1fr);
      gap: 1.5rem;
    }
  }

  .board-column {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
    max-width: 480px;
  }

  .turn-strip {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.625rem 0.75rem;
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    font-size: 0.9375rem;
  }

  .board-frame {
    position: relative;
    width: 100%;
    aspect-ratio: 1 / 1;
  }

  .board-grid {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-rows: repeat(8, minmax(0, 1fr));
    width: 100%;
    height: 100%;
    border: 1px solid var(--border-strong);
    background-color: var(--bg-board-dark);
    touch-action: manipulation;
  }

  .cell {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: 0;
    margin: 0;
    border: 0;
    overflow: hidden;
    cursor: pointer;
    background-color: var(--bg-board-light);
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .cell-dark {
    background-color: var(--bg-board-dark);
  }

  .cell-selected {
    background-color: var(--bg-board-selected);
    box-shadow: inset 0 0 0 2px var(--accent-primary), inset 0 0 0 4px var(--bg-canvas);
  }

  .cell-valid {
    background-color: var(--bg-board-valid);
    box-shadow: inset 0 0 0 2px var(--accent-secondary);
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
    z-index: 2;
  }

  .coords-ranks {
    position: absolute;
    inset: 1px auto 1px 3px;
    display: grid;
    grid-template-rows: repeat(8, minmax(0, 1fr));
    pointer-events: none;
    font-size: 0.625rem;
    line-height: 1;
    color: var(--text-secondary);
    font-family: var(--font-mono);
  }

  .coords-ranks span {
    padding-top: 2px;
  }

  .coords-files {
    position: absolute;
    inset: auto 1px 2px 1px;
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    pointer-events: none;
    font-size: 0.625rem;
    line-height: 1;
    color: var(--text-secondary);
    font-family: var(--font-mono);
  }

  .coords-files span {
    text-align: right;
    padding-right: 3px;
  }

  .piece-svg,
  .target-svg {
    width: 78%;
    height: 78%;
    display: block;
    pointer-events: none;
  }

  .live-status {
    font-size: 0.875rem;
    color: var(--text-secondary);
    padding: 0.5rem 0.75rem;
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    min-height: 2.5rem;
  }

  .side-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .section-heading {
    font-size: 0.9375rem;
    font-weight: 600;
    margin-bottom: 0.5rem;
  }

  .move-list {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.875rem;
    max-height: 260px;
    overflow-y: auto;
  }

  .move-list li {
    display: flex;
    gap: 0.5rem;
    color: var(--text-secondary);
  }
</style>
