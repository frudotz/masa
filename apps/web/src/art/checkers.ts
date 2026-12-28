/* Dama: the plain Turkish board, one wood with scored lines, and turned discs. */

const tones = {
  w: {
    top: '#f4e6c6',
    side: '#c9ae7c',
    line: '#5b4224',
    groove: '#cdb588',
    shine: '#fffaf0',
  },
  b: {
    top: '#4a2c20',
    side: '#2a1710',
    line: '#170b07',
    groove: '#7d5645',
    shine: '#7a5344',
  },
} as const;

/* One disc: side wall, then the top with two turned grooves. */
function disc(tone: 'w' | 'b', y: number): string {
  const t = tones[tone];
  return (
    `<path d="M-37 ${y - 13}V${y}A37 32 0 0 0 37 ${y}V${y - 13}z" fill="${t.side}" stroke="${t.line}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<ellipse cy="${y - 13}" rx="37" ry="32" fill="${t.top}" stroke="${t.line}" stroke-width="2.4"/>` +
    `<ellipse cy="${y - 13}" rx="28" ry="23.5" fill="none" stroke="${t.groove}" stroke-width="3"/>` +
    `<ellipse cy="${y - 13}" rx="11" ry="9" fill="none" stroke="${t.groove}" stroke-width="2.6"/>` +
    `<path d="M-31 ${y - 22}A33 28 0 0 1-8 ${y - 40}" fill="none" stroke="${t.shine}" stroke-width="2.6" stroke-linecap="round"/>`
  );
}

/** Piece letters of the rules: `w` and `b` men, `W` and `B` kings, two discs stacked. */
export function discArt(piece: string): string {
  const tone = piece.toLowerCase() === 'w' ? 'w' : 'b';
  return disc(tone, 5) + (piece === piece.toUpperCase() ? disc(tone, -14) : '');
}

export function boardLines(): string {
  let lines = '';
  for (let i = 1; i < 8; i++) lines += `M${i * 100} 0V800M0 ${i * 100}H800`;
  return (
    '<path d="M0 0H800V6H6V800H0z" fill="#3a1f10" opacity=".5"/>' +
    `<path d="${lines}" stroke="#5a3215" stroke-width="3.2"/><path d="${lines}" transform="translate(2.4 2.4)" stroke="#f6d9a6" stroke-width="1.4" opacity=".7"/>` +
    '<path d="M0 0H800V800H0z" fill="none" stroke="#2e170b" stroke-width="4"/>'
  );
}
