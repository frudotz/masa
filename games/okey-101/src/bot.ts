import { fine, offered, rackOf } from './game';
import type { Okey101Action, Okey101View } from './game';
import { extensions, applyMove, canOpenSets, openingMinimums } from './moves';
import type { Rack, Move } from './moves';
import { solve } from './sets';
import { isOkey, okeyFace, playsAs, numberOf, colourOf } from './tiles';

function options(rack: Rack, wild: number, required?: number): Move[] {
  const { hand, rows, mode } = rack;
  const moves: Move[] = [];
  if (rack.mustDiscard) return moves;
  if (mode !== 'pairs' && hand.length >= 4) {
    const { melds, score, rest } = solve(
      hand,
      wild,
      'sets',
      true,
      required,
      mode ? undefined : openingMinimums(rack).sets,
    );
    if (melds.length && (mode || canOpenSets(rack, score, rest.length)))
      moves.push({ type: 'lay', melds });
  }
  if (mode !== 'sets' || rows.some((r) => r.tiles.length === 2)) {
    const { melds } = solve(hand, wild, 'pairs', true, required);
    if (melds.length >= (mode ? 1 : openingMinimums(rack).pairs))
      moves.push({ type: 'lay', melds });
  }
  if (mode)
    rows.forEach((r, row) => {
      const ends = extensions(r, wild);
      for (const tile of hand) {
        const f = playsAs(tile, wild);
        if (hand.length > 1)
          for (const face of ends)
            if (f === null || face === f)
              moves.push({ type: 'add', row, tile, face });
        r.tiles.forEach((joker, i) => {
          if (isOkey(joker, wild) && r.faces[i] === f) {
            const move = { type: 'swap', row, tile, joker } as const;
            if (applyMove(rack, move, 0, wild)) moves.push(move);
          }
        });
      }
    });
  return moves;
}

/** Representative layouts, individual table operations and every discard.
 * Custom layouts and compound takes are accepted separately by validate. */
export function legalActions(view: Okey101View): Okey101Action[] {
  const { seat, table, hand } = view;
  if (seat === null || table.end) return [];
  if (table.phase === 'over') return [{ type: 'deal' }];
  if (table.turn !== seat) return [];
  const wild = okeyFace(table.indicator);
  if (table.phase === 'draw') {
    const actions: Okey101Action[] = [{ type: 'draw' }];
    const top = offered(table);
    if (top !== undefined) {
      const rack = rackOf(view, true);
      for (const m of options(rack, wild, top)) {
        const next = applyMove(rack, m, seat, wild);
        if (next && !next.hand.includes(top))
          actions.push({ type: 'take', moves: [m] });
      }
    }
    return actions;
  }
  return [
    ...options(rackOf(view), wild),
    ...hand.map((tile) => ({ type: 'discard' as const, tile })),
  ];
}

function discard(rack: Rack, wild: number) {
  const { hand, rows, mode } = rack;
  const sets = mode ? null : solve(hand, wild, 'sets', true);
  const pairs = mode ? null : solve(hand, wild, 'pairs', true);
  const paired = pairs && pairs.melds.length >= 3 && (sets?.score ?? 0) < 75;
  const plan = paired ? pairs : sets;
  function value(t: number) {
    const f = playsAs(t, wild);
    if (f === null) return -10000;
    let score = -fine(rows, t, wild) * 10;
    if (plan && !plan.rest.includes(t)) score -= 100;
    if (!mode) {
      for (const other of hand) {
        if (other === t) continue;
        const b = playsAs(other, wild);
        if (b === null) continue;
        if (b === f) score -= paired ? 20 : 1;
        else if (
          !paired &&
          (numberOf(f) === numberOf(b) ||
            (colourOf(f) === colourOf(b) && Math.abs(f - b) <= 2))
        )
          score -= 6;
      }
    }
    return score + (mode || paired ? 1 : -0.25) * numberOf(f);
  }
  let tile = hand[0]!,
    best = -Infinity;
  for (const t of hand) {
    const v = value(t);
    if (v > best) {
      tile = t;
      best = v;
    }
  }
  return tile;
}
export function chooseAction(view: Okey101View): Okey101Action | null {
  const actions = legalActions(view);
  const { table, hand } = view;
  if (!actions.length || table.phase === 'over') return actions[0] ?? null;
  const wild = okeyFace(table.indicator);
  if (table.phase === 'draw') {
    // Do not trade a discard for a stranded joker.
    return (
      actions.find((a) => a.type === 'take' && a.moves[0]?.type !== 'swap') ??
      actions[0]!
    );
  }
  const rack = rackOf(view);
  if (hand.length === 1)
    return actions.find((a) => a.type === 'swap') ?? actions[0]!;
  const lay = actions.find((a) => a.type === 'lay');
  if (lay) return lay;
  const adds = actions.filter((a) => a.type === 'add');
  const swap = actions.find((a) => a.type === 'swap');
  if (swap) {
    const after = applyMove(rack, swap, table.turn, wild)!;
    if (
      options(after, wild).some((m) =>
        m.type === 'lay'
          ? m.melds.some((r) => r.tiles.includes(swap.joker))
          : m.type === 'add' && m.tile === swap.joker,
      )
    )
      return swap;
  }
  if (adds.length) {
    // Preserve a wild for the winning discard.
    if (hand.length === 2)
      return adds.find((a) => !isOkey(a.tile, wild)) ?? adds[0]!;
    return adds.find((a) => isOkey(a.tile, wild)) ?? adds[0]!;
  }
  return { type: 'discard', tile: discard(rack, wild) };
}
