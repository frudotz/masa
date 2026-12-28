import '../src/styles/tokens.css';
import '../src/styles/base.css';
import './style.css';
import {
  applyMove,
  createInitialBoard,
  getLegalMovesForSquare,
  indexToCoord,
  isDarkSquare,
  type BoardState,
  type Move
} from '../src/games/checkers/engine.ts';

const root = document.getElementById('baseline-app');
if (!root) throw new Error('Missing #baseline-app');

let board: BoardState = createInitialBoard();
let selectedIndex: number | null = null;
let focusedIndex = 40;
let liveText = 'Arrow keys move focus, Enter or Space selects and moves, Escape cancels.';

const layout = document.createElement('div');
layout.className = 'table-layout';

const boardCol = document.createElement('div');
boardCol.className = 'board-column';

const turnStrip = document.createElement('div');
turnStrip.className = 'turn-strip';
const turnText = document.createElement('strong');
const selText = document.createElement('span');
selText.className = 'mono muted';
turnStrip.append(turnText, selText);

const grid = document.createElement('div');
grid.className = 'board-grid';
grid.setAttribute('role', 'group');
grid.setAttribute('aria-label', 'Grid Checkers');
grid.dataset.testid = 'baseline-board';

const liveEl = document.createElement('div');
liveEl.className = 'live-status';
liveEl.setAttribute('role', 'status');
liveEl.setAttribute('aria-live', 'polite');
liveEl.setAttribute('aria-atomic', 'true');
liveEl.dataset.testid = 'baseline-live-region';

const sidePanel = document.createElement('aside');
sidePanel.className = 'panel controls';

const cancelBtn = document.createElement('button');
cancelBtn.type = 'button';
cancelBtn.className = 'btn';
cancelBtn.textContent = 'Cancel selection';
cancelBtn.addEventListener('click', () => {
  if (selectedIndex === null) return;
  selectedIndex = null;
  liveText = 'Selection cancelled.';
  render();
});

const resetBtn = document.createElement('button');
resetBtn.type = 'button';
resetBtn.className = 'btn btn-ghost';
resetBtn.textContent = 'Reset board';
resetBtn.addEventListener('click', () => {
  board = createInitialBoard();
  selectedIndex = null;
  focusedIndex = 40;
  liveText = 'Board reset.';
  render();
});

sidePanel.append(cancelBtn, resetBtn);
boardCol.append(turnStrip, grid, liveEl);
layout.append(boardCol, sidePanel);
root.append(layout);

const buttons: HTMLButtonElement[] = [];

function pieceSvg(owner: 1 | 2, king: boolean): string {
  if (owner === 1) {
    const inner = king
      ? '<polygon points="18,9 21,15 27,15 22,19 24,25 18,21 12,25 14,19 9,15 15,15" fill="var(--piece-p1-stroke)"/>'
      : '<circle cx="18" cy="18" r="4" fill="var(--piece-p1-stroke)"/>';
    return `<svg class="piece-svg" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="13" fill="var(--piece-p1)" stroke="var(--piece-p1-stroke)" stroke-width="2"/>${inner}</svg>`;
  }
  const inner = king
    ? '<rect x="13" y="13" width="10" height="10" fill="none" stroke="var(--piece-p2-stroke)" stroke-width="2"/>'
    : '<polygon points="18,12 24,18 18,24 12,18" fill="none" stroke="var(--piece-p2-stroke)" stroke-width="2"/>';
  return `<svg class="piece-svg" viewBox="0 0 36 36" aria-hidden="true"><polygon points="18,4 32,18 18,32 4,18" fill="var(--piece-p2)" stroke="var(--piece-p2-stroke)" stroke-width="2"/>${inner}</svg>`;
}

const VALID_SVG =
  '<svg class="target-svg" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="10" fill="none" stroke="var(--text-primary)" stroke-width="2" stroke-dasharray="4 3"/><circle cx="18" cy="18" r="3.5" fill="var(--text-primary)"/></svg>';

for (let i = 0; i < 64; i += 1) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.coord = indexToCoord(i);
  btn.dataset.index = String(i);
  btn.addEventListener('click', () => activate(i));
  btn.addEventListener('keydown', (event) => handleKeyDown(event, i));
  buttons.push(btn);
  grid.append(btn);
}

function legalMap(): Map<number, Move> {
  const map = new Map<number, Move>();
  if (selectedIndex === null) return map;
  for (const move of getLegalMovesForSquare(board, selectedIndex)) {
    map.set(move.to, move);
  }
  return map;
}

function activate(index: number): void {
  focusedIndex = index;
  if (selectedIndex === index) {
    selectedIndex = null;
    liveText = 'Selection cancelled.';
    render();
    return;
  }
  const targets = legalMap();
  const move = targets.get(index);
  if (move && selectedIndex !== null) {
    board = applyMove(board, move);
    selectedIndex = null;
    liveText = `Moved from ${indexToCoord(move.from)} to ${indexToCoord(move.to)}.`;
    render();
    return;
  }
  const piece = board.cells[index];
  if (piece && piece.owner === board.turn) {
    selectedIndex = index;
    const moves = getLegalMovesForSquare(board, index);
    liveText = `Selected ${indexToCoord(index)}. ${moves.length} valid moves.`;
    render();
    return;
  }
  if (selectedIndex !== null) {
    liveText = `No valid move to ${indexToCoord(index)}.`;
    render();
  }
}

function handleKeyDown(event: KeyboardEvent, index: number): void {
  const row = Math.floor(index / 8);
  const col = index % 8;
  let next: number | null = null;
  if (event.key === 'ArrowRight') next = row * 8 + Math.min(7, col + 1);
  else if (event.key === 'ArrowLeft') next = row * 8 + Math.max(0, col - 1);
  else if (event.key === 'ArrowDown') next = Math.min(7, row + 1) * 8 + col;
  else if (event.key === 'ArrowUp') next = Math.max(0, row - 1) * 8 + col;
  else if (event.key === 'Home') next = row * 8;
  else if (event.key === 'End') next = row * 8 + 7;
  else if (event.key === 'Escape' && selectedIndex !== null) {
    event.preventDefault();
    selectedIndex = null;
    liveText = 'Selection cancelled.';
    render();
    return;
  }
  if (next !== null) {
    event.preventDefault();
    focusedIndex = next;
    render();
    buttons[next]?.focus();
  }
}

function render(): void {
  const targets = legalMap();
  turnText.textContent = board.turn === 1 ? 'Turn: Player 1 (Disc)' : 'Turn: Player 2 (Diamond)';
  selText.textContent = selectedIndex !== null ? `Selected: ${indexToCoord(selectedIndex)}` : 'Selected: None';
  cancelBtn.disabled = selectedIndex === null;
  liveEl.textContent = liveText;

  for (let i = 0; i < 64; i += 1) {
    const btn = buttons[i]!;
    const cell = board.cells[i];
    const selected = selectedIndex === i;
    const valid = targets.has(i);
    btn.tabIndex = i === focusedIndex ? 0 : -1;
    btn.className = [
      'cell',
      isDarkSquare(i) ? 'cell-dark' : 'cell-light',
      selected ? 'cell-selected' : '',
      valid ? 'cell-valid' : ''
    ]
      .filter(Boolean)
      .join(' ');
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      `${indexToCoord(i)}, ${cell ? `Player ${cell.owner}` : 'empty'}${valid ? ', valid move' : ''}`
    );
    btn.innerHTML = cell ? pieceSvg(cell.owner, cell.king) : valid ? VALID_SVG : '';
  }
}

render();
