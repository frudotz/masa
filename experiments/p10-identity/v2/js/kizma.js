/* Kızma Birader: printed cardboard board, 11x11 cross, 40 cells, and plastic pawns. One cell = 100 units. */
(() => {
  const n = M.n;
  /** Track, clockwise. Index 0 is the start cell of the top-left yard. */
  const track = [];
  const go = (x, y, dx, dy, steps) => {
    for (let i = 0; i < steps; i++) track.push([x + dx * i, y + dy * i]);
  };
  go(0, 4, 1, 0, 4);
  go(4, 4, 0, -1, 4);
  go(4, 0, 1, 0, 2);
  go(6, 0, 0, 1, 4);
  go(6, 4, 1, 0, 4);
  go(10, 4, 0, 1, 2);
  go(10, 6, -1, 0, 4);
  go(6, 6, 0, 1, 4);
  go(6, 10, -1, 0, 2);
  go(4, 10, 0, -1, 4);
  go(4, 6, -1, 0, 4);
  go(0, 6, 0, -1, 2);

  /* Seats clockwise from the bottom left: the local player always sits there. */
  const seats = [
    { id: 'kirmizi', ad: 'kırmızı', c: '#cf2f23', d: '#8f1a12', l: '#ee6a58', yazi: '#fff', start: 30, yard: [0, 7], home: [5, 9, 0, -1] },
    { id: 'yesil', ad: 'yeşil', c: '#1c7a45', d: '#0d4d29', l: '#4aa671', yazi: '#fff', start: 0, yard: [0, 0], home: [1, 5, 1, 0] },
    { id: 'mavi', ad: 'mavi', c: '#1f5cab', d: '#103a74', l: '#5a90d6', yazi: '#fff', start: 10, yard: [7, 0], home: [5, 1, 0, 1] },
    { id: 'sari', ad: 'sarı', c: '#f2b61c', d: '#a97406', l: '#ffd968', yazi: '#231c10', start: 20, yard: [7, 7], home: [9, 5, -1, 0] },
  ];
  /* Printed marks, so colour is never the only sign. Centred on 0,0, about 20 units wide. */
  const marks = [
    '<circle r="10"/>',
    '<path d="M0-12L12 9H-12z"/>',
    '<path d="M-9.500-9.500h19v19h-19z"/>',
    '<path d="M0-13L13 0L0 13L-13 0z"/>',
  ];
  const holes = (s) => {
    const [x, y] = seats[s].yard;
    return [
      [x + 1.28, y + 1.0],
      [x + 2.72, y + 1.0],
      [x + 1.28, y + 2.28],
      [x + 2.72, y + 2.28],
    ];
  };
  /** Board position of a pawn: -1 yard, 0..39 steps from its own start, 40..43 home. */
  const place = (s, i, step) => {
    if (step < 0) return holes(s)[i];
    if (step < 40) {
      const [x, y] = track[(seats[s].start + step) % 40];
      return [x + 0.5, y + 0.5];
    }
    const [x, y, dx, dy] = seats[s].home;
    return [x + dx * (step - 40) + 0.5, y + dy * (step - 40) + 0.5];
  };

  /** Pawn with its foot on 0,0. Light comes from the upper left, as on every piece in Masa. */
  const pawn = (s) => {
    const { c, d, l, yazi } = seats[s];
    return (
      `<ellipse class="golge" cx="7" cy="3" rx="33" ry="14" fill="#1b1510" opacity=".28"/>` +
      `<g class="govde"><path d="M-29-1C-29-13-13-15-10.500-52H10.500C13-15 29-13 29-1C29 8 16 14 0 14S-29 8-29-1Z" fill="${c}" stroke="${d}" stroke-width="3.400" stroke-linejoin="round"/>` +
      `<path d="M10.500-51C13-15 29-13 29-1C29 7 18 12.500 4 13C15 5 7-20 5-51Z" fill="${d}" opacity=".5"/>` +
      `<path d="M-6-44C-7-25-11-14-19-7" fill="none" stroke="${l}" stroke-width="4.500" stroke-linecap="round"/>` +
      `<circle cy="-65" r="19.500" fill="${c}" stroke="${d}" stroke-width="3.400"/>` +
      `<path d="M12-78A18 18 0 0 1-2-47.500A24 24 0 0 0 12-78Z" fill="${d}" opacity=".5"/>` +
      `<ellipse cx="-7" cy="-72" rx="6" ry="4.200" fill="${l}" transform="rotate(-35 -7 -72)"/>` +
      `<g fill="${yazi}" transform="translate(1 -7) scale(.62 .56)">${marks[s]}</g></g>`
    );
  };

  const cell = (x, y, fill = '#fff', extra = '') =>
    `<g transform="translate(${x * 100 + 50} ${y * 100 + 50})"><circle r="39" fill="${fill}" stroke="#2a211a" stroke-width="5"/>${extra}</g>`;

  const board = (id, names, turn) => {
    let s = `<rect x="4" y="14" width="1092" height="1100" rx="16" fill="#8d8168"/><rect width="1100" height="1100" rx="16" fill="#f8f1dc"/>`;
    seats.forEach((seat, i) => {
      const [x, y] = seat.yard;
      const left = x === 0;
      const top = y === 0;
      const X = left ? 0 : 715;
      const Y = top ? 0 : 715;
      const r = (outer, inner, a, b) => (a === left && b === top ? outer : a !== left && b !== top ? inner : 0);
      const tl = r(16, 60, true, true), tr = r(16, 60, false, true), br = r(16, 60, false, false), bl = r(16, 60, true, false);
      s += `<path d="M${X + tl} ${Y}H${X + 385 - tr}a${tr} ${tr} 0 0 1 ${tr} ${tr}V${Y + 385 - br}a${br} ${br} 0 0 1-${br} ${br}H${X + bl}a${bl} ${bl} 0 0 1-${bl}-${bl}V${Y + tl}a${tl} ${tl} 0 0 1 ${tl}-${tl}z" fill="${seat.c}"/>`;
      if (names) s += `<rect class="cerceve" data-koltuk="${i}" x="${X + 20}" y="${Y + 20}" width="345" height="345" rx="30" fill="none" stroke="${seat.yazi}" stroke-width="8"/>`;
      for (const [hx, hy] of holes(i))
        s += `<circle cx="${hx * 100}" cy="${hy * 100}" r="43" fill="#f8f1dc" stroke="#2a211a" stroke-width="5"/>`;
      const name = names?.[i];
      if (name)
        s += `<g class="ad${turn === i ? ' sirada' : ''}" data-koltuk="${i}"><text x="${X + 192}" y="${Y + 341}" text-anchor="middle" fill="${seat.yazi}">${name}</text></g>`;
    });
    s += `<path d="M${track.map(([x, y]) => `${x * 100 + 50} ${y * 100 + 50}`).join('L')}Z" fill="none" stroke="#2a211a" stroke-width="7"/>`;
    seats.forEach((seat) => {
      const [x, y, dx, dy] = seat.home;
      s += `<path d="M${(x - dx) * 100 + 50} ${(y - dy) * 100 + 50}l${dx * 400} ${dy * 400}" stroke="${seat.c}" stroke-width="16"/>`;
    });
    track.forEach(([x, y], i) => {
      const own = seats.findIndex((q) => q.start === i);
      if (own < 0) return (s += cell(x, y));
      const [nx, ny] = track[(i + 1) % 40];
      const angle = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;
      s += cell(x, y, seats[own].c, `<path d="M-20-7H2V-19L23 0L2 19V7H-20z" fill="${seats[own].yazi}" transform="rotate(${angle})"/>`);
    });
    seats.forEach((seat, i) => {
      const [x, y, dx, dy] = seat.home;
      for (let k = 0; k < 4; k++)
        s += cell(x + dx * k, y + dy * k, seat.c, `<g fill="${seat.yazi}" transform="scale(1.35)">${marks[i]}</g>`);
    });
    /* Middle: the four colours meet; plain print, no picture. */
    s += `<g transform="translate(550 550) rotate(45)">${seats.map((q, i) => `<path d="M0 0H-30V30H0z" transform="rotate(${[-45 + 0, 45, 135, 225][i] + 45})" fill="${q.c}"/>`).join('')}</g>`;
    /* The fold of the cardboard. */
    s += `<path d="M549 0V1100" stroke="#2a211a" stroke-width="1.500" opacity=".22"/><path d="M551.500 0V1100" stroke="#fff" stroke-width="2" opacity=".35"/>`;
    return s;
  };
  /** state: { pawns: [[step x4] x seats], names, turn }. */
  const svg = (id, state, extra = '') => {
    const pawns = [];
    state.pawns.forEach((list, s) =>
      list.forEach((step, i) => {
        const [x, y] = place(s, i, step);
        pawns.push({ s, i, x, y });
      }),
    );
    pawns.sort((a, b) => a.y - b.y);
    return (
      `<svg class="kizma" viewBox="-4 -6 1108 1126" ${extra}>${board(id, state.names, state.turn)}<g class="hedefler"></g><g class="piyonlar">` +
      pawns
        .map((p) => `<g class="piyon" data-s="${p.s}" data-i="${p.i}" transform="translate(${n(p.x * 100)} ${n(p.y * 100 + 14)})"><g class="ic" transform="scale(1.1)">${pawn(p.s)}</g></g>`)
        .join('') +
      `</g></svg>`
    );
  };
  M.kizma = { track, seats, marks, place, pawn, svg };
})();
