/* Dama: the plain Turkish board, one wood with scored lines, and turned discs. One cell = 100 units. */
(() => {
  const n = M.n;
  let wood;
  const woods = () =>
    (wood ??= {
      field: M.wood(11, [226, 178, 116], [190, 134, 76]),
      frame: M.wood(5, [122, 74, 42], [84, 47, 25], 720, 120),
    });
  const tones = [
    { top: '#f4e6c6', side: '#c9ae7c', line: '#5b4224', groove: '#cdb588', shine: '#fffaf0' },
    { top: '#4a2c20', side: '#2a1710', line: '#170b07', groove: '#7d5645', shine: '#7a5344' },
  ];
  /* One disc: side wall, then the top with two turned grooves. */
  const disc = (t, y) =>
    `<path d="M-37 ${y - 13}V${y}A37 32 0 0 0 37 ${y}V${y - 13}z" fill="${t.side}" stroke="${t.line}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<ellipse cy="${y - 13}" rx="37" ry="32" fill="${t.top}" stroke="${t.line}" stroke-width="2.4"/>` +
    `<ellipse cy="${y - 13}" rx="28" ry="23.500" fill="none" stroke="${t.groove}" stroke-width="3"/>` +
    `<ellipse cy="${y - 13}" rx="11" ry="9" fill="none" stroke="${t.groove}" stroke-width="2.600"/>` +
    `<path d="M-31 ${y - 22}A33 28 0 0 1-8 ${y - 40}" fill="none" stroke="${t.shine}" stroke-width="2.600" stroke-linecap="round"/>`;
  /** piece letter from the engine: w b men, W B kings (two discs stacked). */
  const piece = (p) => {
    const t = tones[p.toLowerCase() === 'w' ? 0 : 1];
    const king = p !== p.toLowerCase();
    return (
      `<ellipse class="golge" cx="${king ? 11 : 7}" cy="${king ? 13 : 9}" rx="38" ry="33" fill="#2b1608" opacity=".34"/>` +
      `<g class="govde">${disc(t, 5)}${king ? disc(t, -14) : ''}</g>`
    );
  };
  const xy = (sq) => [(sq % 8) * 100 + 50, (7 - Math.floor(sq / 8)) * 100 + 50];
  const svg = (id, state, extra = '') => {
    const w = woods();
    const B = state.dar ? 20 : 44;
    let s = `<defs><clipPath id="${id}k"><rect x="${-B}" y="${-B}" width="${800 + 2 * B}" height="${800 + 2 * B}" rx="10"/></clipPath></defs>`;
    s += `<rect x="${-B}" y="${-B + 14}" width="${800 + 2 * B}" height="${800 + 2 * B}" rx="10" fill="#3a1f10"/>`;
    s += `<g clip-path="url(#${id}k)">`;
    /* Mitred frame: four mouldings, the side ones turned. */
    const side = 800 + 2 * B;
    for (let i = 0; i < 4; i++)
      s += `<g transform="rotate(${i * 90} 400 400)"><path d="M${-B} ${-B}H${800 + B}L800 0H0z" fill="#6b3d22"/><clipPath id="${id}c${i}"><path d="M${-B} ${-B}H${800 + B}L800 0H0z"/></clipPath><image href="${w.frame}" x="${-B}" y="${-B}" width="${side}" height="${side / 6}" preserveAspectRatio="none" clip-path="url(#${id}c${i})"/><path d="M${-B} ${-B}L0 0" stroke="#2e170b" stroke-width="2"/></g>`;
    s += `</g><image href="${w.field}" width="800" height="800" preserveAspectRatio="none"/>`;
    s += `<path d="M0 0H800V6H6V800H0z" fill="#3a1f10" opacity=".5"/>`;
    let lines = '';
    for (let i = 1; i < 8; i++) lines += `M${i * 100} 0V800M0 ${i * 100}H800`;
    s += `<path d="${lines}" stroke="#5a3215" stroke-width="3.200"/><path d="${lines}" transform="translate(2.400 2.400)" stroke="#f6d9a6" stroke-width="1.400" opacity=".7"/><path d="M0 0H800V800H0z" fill="none" stroke="#2e170b" stroke-width="4"/>`;
    s += `<g fill="#f0d3a4" class="kenar">${(state.dar ? [] : [...'abcdefgh']).map((c, i) => `<text x="${i * 100 + 50}" y="832" text-anchor="middle">${c}</text><text x="-22" y="${i * 100 + 58}" text-anchor="middle">${8 - i}</text>`).join('')}</g>`;
    s += `<g class="son">${(state.last ?? []).map((q, i) => { const [x, y] = xy(q); return i === 0 ? `<rect x="${x - 47}" y="${y - 47}" width="94" height="94" fill="#5a3215" opacity=".26"/>` : `<rect x="${x - 47}" y="${y - 47}" width="94" height="94" fill="#5a3215" opacity=".26"/>`; }).join('')}</g>`;
    s += `<g class="hedefler"></g><g class="taslar">`;
    for (let rank = 7; rank >= 0; rank--)
      for (let file = 0; file < 8; file++) {
        const q = rank * 8 + file;
        const p = state.board[q];
        if (p === '.') continue;
        const [x, y] = xy(q);
        s += `<g class="tas" data-q="${q}" transform="translate(${n(x)} ${n(y)})"><g class="ic">${piece(p)}</g></g>`;
      }
    return `<svg class="dama" viewBox="${-B - 2} ${-B - 2} ${side + 4} ${side + 18}" ${extra}>${s}</g></svg>`;
  };
  M.dama = { svg, piece, xy };
})();
