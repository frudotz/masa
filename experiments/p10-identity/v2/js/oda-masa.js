/* The whole table from above, with four chairs. Used while people arrive. Units: table 620x520. */
M.odaMasa = (seats, centre) => {
  const colors = M.kizma.seats;
  const chair = (i) => {
    const s = seats[i];
    const c = colors[i];
    const body = s
      ? `<g><rect x="-62" y="-4" width="124" height="104" rx="26" fill="#1b2a27" opacity=".16" transform="translate(7 9)"/><rect x="-60" y="-6" width="120" height="100" rx="24" fill="${c.c}" stroke="${c.d}" stroke-width="3"/><path d="M-44 14C-20 7 20 7 44 14" fill="none" stroke="${c.l}" stroke-width="4" stroke-linecap="round"/><path d="M-66 92C-40 108 40 108 66 92" fill="none" stroke="#2b3734" stroke-width="15" stroke-linecap="round"/><path d="M-64 90C-38 105 38 105 64 90" fill="none" stroke="#7b8a86" stroke-width="4" stroke-linecap="round"/></g>`
      : `<g><rect x="-60" y="-34" width="120" height="100" rx="24" fill="#f4f6f3" stroke="#46524f" stroke-width="3" stroke-dasharray="9 8"/><path d="M-66 64C-40 80 40 80 66 64" fill="none" stroke="#46524f" stroke-width="3" stroke-dasharray="9 8" stroke-linecap="round"/></g>`;
    const [x, y, a] = [[310, 548, 0], [-28, 260, 90], [310, -28, 180], [648, 260, 270]][i];
    return `<g transform="translate(${x} ${y}) rotate(${a})">${body}</g>`;
  };
  const label = (i) => {
    const s = seats[i];
    const [x, y] = [[310, 486], [72, 254], [310, 40], [548, 254]][i];
    const pawn = s ? `<g transform="translate(${x} ${y + (i % 2 ? 72 : -999)}) scale(.62)">${M.kizma.pawn(i)}</g>` : '';
    return `<text x="${x}" y="${y}" text-anchor="middle" class="kim">${s ? s.ad : 'boş'}</text>${s?.sen ? '' : ''}${i % 2 ? pawn : ''}`;
  };
  return `<svg class="odamasa" viewBox="-140 -140 900 800" role="img" aria-label="${seats.map((s, i) => (s ? `${s.ad} ${colors[i].ad} sandalyede` : `${colors[i].ad} sandalye boş`)).join(', ')}">
    ${[0, 1, 2, 3].map(chair).join('')}
    <rect x="8" y="16" width="620" height="520" rx="34" fill="#1b2a27" opacity=".22"/>
    <rect width="620" height="520" rx="34" fill="#46524f"/><rect x="3" y="3" width="614" height="514" rx="31" fill="none" stroke="#a7b4b0" stroke-width="2.500"/><rect x="9" y="9" width="602" height="502" rx="26" fill="#a9cdc4"/>
    <g transform="translate(140 78) scale(.309)">${centre}</g>${[0, 1, 2, 3].map(label).join('')}</svg>`;
};
