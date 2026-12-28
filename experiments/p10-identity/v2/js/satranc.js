/* Chess: a printed vinyl roll-up mat, two clear tones, coordinates in the margin. One square = 100 units. */
(() => {
  const light = '#eef0e6';
  const dark = '#7896a8';
  const xy = (sq) => [(sq % 8) * 100, (7 - Math.floor(sq / 8)) * 100];
  const svg = (id, state, extra = '') => {
    const B = 40;
    let s = `<defs>${M.chessDefs(id)}</defs><rect x="${-B}" y="${-B}" width="880" height="880" rx="5" fill="${light}"/>`;
    s += `<rect x="-5" y="-5" width="810" height="810" fill="${dark}"/><rect width="800" height="800" fill="${light}"/>`;
    let d = '';
    for (let q = 0; q < 64; q++) if (((q % 8) + (q >> 3)) % 2 === 0) { const [x, y] = xy(q); d += `M${x} ${y}h100v100h-100z`; }
    s += `<path d="${d}" fill="${dark}"/>`;
    s += `<g class="son">${(state.last ?? []).map((q) => { const [x, y] = xy(q); return `<rect x="${x}" y="${y}" width="100" height="100" fill="#e2b93b" opacity=".62"/>`; }).join('')}</g>`;
    s += `<g class="kenar" fill="#3f5a69" text-anchor="middle">${[...'abcdefgh'].map((c, i) => `<text x="${i * 100 + 50}" y="829">${c}</text><text x="-22" y="${i * 100 + 58}">${8 - i}</text>`).join('')}</g>`;
    s += `<g class="hedefler"></g><g class="taslar">`;
    [...state.board].forEach((p, q) => {
      if (p === '.') return;
      const [x, y] = xy(q);
      const id2 = (p === p.toUpperCase() ? 'w' : 'b') + p.toLowerCase();
      s += `<g class="tas" data-q="${q}" transform="translate(${x} ${y})"><use href="#${id}${id2}" x="3" y="0" width="94" height="94"/></g>`;
    });
    return `<svg class="satranc" viewBox="${-B} ${-B} 880 880" ${extra}>${s}</g></svg>`;
  };
  M.satranc = { svg, xy };
})();
