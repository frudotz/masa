/* Staunton pieces, drawn for this project. Each piece is a stack of turned parts in a 100x100 box. */
(() => {
  const n = M.n;
  /** Turned part: right-hand profile [x offset, y] with curves, mirrored around x = 50. */
  const turned = (start, segments) => {
    let d = `M${50 + start[0]} ${start[1]}`;
    const points = [[start]];
    for (const s of segments) {
      const p = [];
      for (let i = 0; i < s.length; i += 2) p.push([s[i], s[i + 1]]);
      d += (p.length === 3 ? 'C' : 'L') + p.map(([x, y]) => `${n(50 + x)} ${n(y)}`).join(' ');
      points.push(p);
    }
    const end = (i) => points[i][points[i].length - 1];
    const last = end(points.length - 1);
    d += `L${n(50 - last[0])} ${last[1]}`;
    for (let i = points.length - 1; i > 0; i--) {
      const p = points[i];
      const prev = end(i - 1);
      const back = p.length === 3 ? [p[1], p[0], prev] : [prev];
      d += (p.length === 3 ? 'C' : 'L') + back.map(([x, y]) => `${n(50 - x)} ${n(y)}`).join(' ');
    }
    return `<path d="${d}Z"/>`;
  };
  const ring = (w, y, h, r = h / 2) =>
    `<rect x="${50 - w}" y="${y}" width="${2 * w}" height="${h}" rx="${r}"/>`;
  const foot = (w) =>
    turned([w - 11, 74], [[w - 9, 79, w - 3, 79, w - 2, 85], [w - 2, 86]]) + ring(w, 85, 8, 2.5);
  const stem = (top, y, bottom) =>
    turned([top, y], [[top + 0.5, y + 14, bottom - 3, 66, bottom, 76]]);

  const shapes = {
    p:
      foot(25) + stem(6.5, 47, 14) + ring(14, 44.5, 5.5) + `<circle cx="50" cy="33" r="13"/>`,
    r:
      foot(28) +
      turned([13, 40], [[13, 55, 14, 66, 18, 76]]) +
      turned([13, 41], [[13, 37, 18, 38, 19, 34], [19, 33]]) +
      `<path d="M29 35V19h9v6h7v-6h10v6h7v-6h9v16z"/>`,
    b:
      foot(26) +
      stem(6, 48, 15) +
      ring(14, 47, 5) +
      ring(10.5, 42.5, 5) +
      turned([0.5, 15], [[7, 20, 13, 27, 13, 34], [13, 39, 10, 42, 8, 43.5]]) +
      `<circle cx="50" cy="13.5" r="4.2"/>` +
      `<path class="ic" d="M57.5 22.5L49.5 33"/>`,
    q:
      foot(28) +
      stem(7, 46, 17) +
      ring(16, 45, 5) +
      ring(11.5, 40.5, 5) +
      turned([9.5, 41], [[12, 33, 16.5, 27, 21.5, 19], [14.5, 23], [12, 14.5], [6, 21.5], [0, 13]]) +
      `<circle cx="50" cy="10.500" r="4.200"/>`,
    k:
      foot(28) +
      stem(7.5, 46, 17) +
      ring(16.5, 45, 5) +
      ring(12, 40.5, 5) +
      turned([9.5, 41], [[11, 33, 13, 29, 15.5, 23], [12, 18.5, 6, 17.5, 0, 17.5]]) +
      `<path d="M47.6 18v-4.6h-4.4V8.8h4.4V4.4h4.8v4.4h4.4v4.6h-4.4V18z"/>`,
    n:
      foot(27) +
      ring(20, 72.5, 5.5) +
      `<path d="M69.5 73C72.5 52 69 31 54.5 21.5L52.5 11.5L46 19C38.5 21 34.5 26.5 32 33.5C29.5 40 25 44.5 21.8 49.5C19.3 53.5 20.8 58.8 24.8 60.3C27.3 61.3 29.3 60.3 31 58.3C33.8 58.8 36.8 57.6 39 55.3C42.5 54.6 45.8 53 48 50.3C47 58.5 35 62 32 73Z"/>` +
      `<path class="ic" d="M53 24.5C62.5 34 65.5 50 63.5 66M57.5 41.5C59 49 58.5 58 56.5 66M26.2 52.4l2.4-1.4M25 60.2C27.500 57.500 30 56.600 33 56.200"/>` +
      `<circle class="goz" cx="40.5" cy="31.5" r="2.3"/>`,
  };
  const looks = {
    w: { a: '#fffdf6', b: '#d9cfb9', line: '#2b2320', part: '#2b2320', width: 2.6, inner: '#2b2320' },
    b: { a: '#4b4542', b: '#221d1c', line: '#120e0e', part: '#8b8078', width: 1.3, inner: '#c9beb3' },
  };
  /** Symbols for all twelve pieces; ids carry a prefix so several boards can share a page. */
  M.chessDefs = (id) =>
    Object.entries(looks)
      .map(
        ([c, l]) =>
          `<linearGradient id="${id}g${c}" x1="0" x2="1" y1="0" y2=".25"><stop offset=".1" stop-color="${l.a}"/><stop offset=".5" stop-color="${l.a}"/><stop offset=".95" stop-color="${l.b}"/></linearGradient>` +
          Object.entries(shapes)
            .map(
              ([k, s]) =>
                `<symbol id="${id}${c}${k}" viewBox="0 0 100 100" overflow="visible">${c === 'b' ? `<g fill="${l.line}" stroke="${l.line}" stroke-width="4.6" stroke-linejoin="round">${s.replaceAll(/<(path|circle) class=[^>]*>/g, '')}</g>` : ''}<g fill="url(#${id}g${c})" stroke="${l.part}" stroke-width="${l.width}" stroke-linejoin="round">${s
                  .replaceAll(
                    'class="ic"',
                    `fill="none" stroke="${l.inner}" stroke-width="2.2" stroke-linecap="round"`,
                  )
                  .replaceAll('class="goz"', `fill="${l.inner}" stroke="none"`)}</g></symbol>`,
            )
            .join(''),
      )
      .join('');
})();
