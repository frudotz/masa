/* Amiral Battı: a page of squared paper and a pen. One printed square = one sea cell = 40 units. */
(() => {
  const n = M.n;
  const U = 40;
  const pen = { mavi: '#1c3f94', kirmizi: '#c22a22' };
  /** A pen line: slightly bowed, ends a little past the mark, never the same twice. */
  const line = (r, x1, y1, x2, y2, wobble = 1.3) => {
    const j = () => (r() - 0.5) * 2 * wobble;
    const dx = x2 - x1;
    const dy = y2 - y1;
    return `M${n(x1 + j())} ${n(y1 + j())}C${n(x1 + dx * 0.3 + j())} ${n(y1 + dy * 0.3 + j())} ${n(x1 + dx * 0.7 + j())} ${n(y1 + dy * 0.7 + j())} ${n(x2 + j())} ${n(y2 + j())}`;
  };
  const stroke = (d, color, w, cls = '') =>
    `<path class="${cls}" d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  /** Hit: a cross gone over twice. Miss: a small filled dot. */
  const hit = (r, x, y, cls = '') => {
    const a = 11;
    const cx = x * U + 20;
    const cy = y * U + 20;
    return stroke(
      line(r, cx - a, cy - a, cx + a, cy + a, 2) + line(r, cx + a, cy - a, cx - a, cy + a, 2),
      pen.kirmizi, 4.4, cls,
    );
  };
  const miss = (r, x, y, cls = '') => {
    const cx = x * U + 20 + (r() - 0.5) * 3;
    const cy = y * U + 20 + (r() - 0.5) * 3;
    return stroke(`M${n(cx - 3)} ${n(cy - 1)}C${n(cx - 1)} ${n(cy - 5)} ${n(cx + 5)} ${n(cy - 3)} ${n(cx + 3)} ${n(cy + 2)}S${n(cx - 4)} ${n(cy + 4)} ${n(cx - 2)} ${n(cy)}`, pen.mavi, 6.2, cls);
  };
  /** Ship outline: hull with a pointed bow, hatched in pen. */
  const ship = (r, s, color = pen.mavi, hatch = true) => {
    const across = s.dir === 'across';
    const L = s.len * U;
    const x = s.x * U;
    const y = s.y * U;
    const p = (a, b) => (across ? [x + a, y + b] : [x + b, y + a]);
    const pts = [p(5, 6), p(L - 15, 5), p(L - 3, 20), p(L - 15, 35), p(5, 34), p(5, 6)];
    let d = '';
    for (let i = 0; i < 5; i++) d += line(r, ...pts[i], ...pts[i + 1], 1);
    let h = '';
    if (hatch)
      for (let a = 14; a < L - 12; a += 8.5) h += line(r, ...p(a - 5, 32), ...p(a + 5, 8), 0.9);
    return stroke(h, color, 1.1) + stroke(d, color, 2.6);
  };
  /** The drawn frame with letters and numbers around a 10x10 sea; origin is cell A1. */
  const frame = (r) => {
    let d = '';
    for (const [a, b, c, e] of [[0, 0, 400, 0], [400, 0, 400, 400], [400, 400, 0, 400], [0, 400, 0, 0]])
      d += line(r, a - 1, b, c + 1, e, 1.6);
    let t = '';
    for (let i = 0; i < 10; i++) {
      t += `<text x="${i * U + 20 + (r() - 0.5) * 3}" y="${-10 + (r() - 0.5) * 2}">${'ABCDEFGHIJ'[i]}</text>`;
      t += `<text x="${-19 + (r() - 0.5) * 2}" y="${i * U + 30 + (r() - 0.5) * 2}">${i + 1}</text>`;
    }
    return stroke(d, pen.mavi, 3) + `<g class="yazi" fill="${pen.mavi}" text-anchor="middle">${t}</g>`;
  };
  /** Red crosses and dots of a shot list: { q: 0..99, hit }. */
  const shots = (r, list) => list.map((s) => (s.hit ? hit : miss)(r, s.q % 10, Math.floor(s.q / 10))).join('');
  /** A sunk ship is ringed in red, as people do. */
  const sunk = (r, s) => {
    const across = s.dir === 'across';
    const w = (across ? s.len : 1) * U;
    const h = (across ? 1 : s.len) * U;
    const x = s.x * U;
    const y = s.y * U;
    let d = '';
    const e = 3;
    for (const [a, b, c, f] of [[x - e, y - e, x + w + e, y - e], [x + w + e, y - e, x + w + e, y + h + e], [x + w + e, y + h + e, x - e, y + h + e], [x - e, y + h + e, x - e, y - e]])
      d += line(r, a, b, c, f, 1.6);
    return stroke(d, pen.kirmizi, 2.6);
  };
  /** A small open notebook for the home table and the room. */
  const book = () => {
    const page = (x, body) => `<g transform="translate(${x} 0)">${body}</g>`;
    const mine = [{ len: 5, x: 1, y: 2, dir: 'down' }, { len: 4, x: 4, y: 1, dir: 'across' }, { len: 3, x: 5, y: 8, dir: 'across' }, { len: 3, x: 8, y: 4, dir: 'down' }, { len: 2, x: 3, y: 5, dir: 'across' }];
    const list = (t) => t.split(' ').map((c) => ({ q: 'ABCDEFGHIJ'.indexOf(c[0]) + 10 * (parseInt(c.slice(1)) - 1), hit: c.endsWith('x') }));
    let lines = '';
    for (let i = 1; i < 24; i++) lines += `M${i * U} 0V${13 * U}`;
    for (let i = 1; i < 13; i++) lines += `M0 ${i * U}H${24 * U}`;
    return `<svg class="defter" viewBox="-6 -6 972 540" aria-hidden="true"><path d="M8 8H952a8 8 0 0 1 8 8V520a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z" fill="#24496b"/><path d="M6 0H954a4 4 0 0 1 4 4V516a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="#fdfdfb"/><path d="${lines}" stroke="#a9c3df" stroke-width="1.800"/>` +
      `<path d="M462 0h18v520h-18z" fill="#33506b" opacity=".13"/><path d="M480 0h12v520h-12z" fill="#33506b" opacity=".07"/><path d="M480 0V520" stroke="#33506b" stroke-width="2" opacity=".5"/>` +
      page(40, `<g transform="translate(0 80)">${frame(M.rng(3)) + mine.map((s, i) => ship(M.rng(i + 2), s)).join('') + shots(M.rng(6), list('E2x F2x G2x H2x C5 G4 E9 J8')) + sunk(M.rng(8), mine[1])}</g>`) +
      page(520, `<g transform="translate(0 80)">${frame(M.rng(13)) + shots(M.rng(16), list('F7x F8x F9x C5x B2 J3 D7 G5 E5 H8')) + sunk(M.rng(18), { len: 3, x: 5, y: 6, dir: 'down' })}</g>`) + `</svg>`;
  };
  M.defter = { book, U, pen, line, stroke, hit, miss, ship, frame, shots, sunk };
})();
