/* Colour cards, own faces: each colour owns a shape (tulip, drop, leaf, sun) and the number sits inside it.
   Card box 200x300 units, origin in the middle. Card text: colour letter + value, e.g. "k7", "mgec", "*4". */
(() => {
  const ink = '#211b18';
  const paper = '#fffdf7';
  const colors = {
    k: { ad: 'kırmızı', sekil: 'lale', c: '#cf2f23', on: '#fff' },
    m: { ad: 'mavi', sekil: 'damla', c: '#1f5cab', on: '#fff' },
    y: { ad: 'yeşil', sekil: 'yaprak', c: '#1c7a45', on: '#fff' },
    s: { ad: 'sarı', sekil: 'güneş', c: '#f2b61c', on: ink },
  };
  const sun = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 43 : 54;
    return `${M.n(Math.cos(a) * r)} ${M.n(Math.sin(a) * r)}`;
  }).join('L');
  /* Shapes, about 108 units across. */
  const shape = {
    k: 'M-41-50C-36-40-29-33-22-30C-16-42-8-52 0-59C8-52 16-42 22-30C29-33 36-40 41-50C57-10 47 46 0 52C-47 46-57-10-41-50Z',
    m: 'M0-60C10-38 45-16 45 13A45 43 0 0 1-45 13C-45-16-10-38 0-60Z',
    y: 'M-50 54C-47 46-43 40-38 34C-58-8-26-54 50-52C58 18 16 60-29 42C-34 46-39 51-42 58Z',
    s: `M${sun}Z`,
  };
  const arrow = 'M-34 6V-6H8V-20L36 0L8 20V6Z';
  const glyph = {
    /* hop over one player */
    gec: `<circle cy="17" r="9"/><path d="M-33 20C-31-24 24-27 28 2" fill="none" stroke="${ink}" stroke-width="10"/><path d="M12 1H44L28 23Z"/>`,
    /* direction turns */
    don: `<g transform="translate(0 -14) scale(.86)"><path d="${arrow}"/></g><g transform="translate(0 18) scale(-.86 .86)"><path d="${arrow}"/></g>`,
  };
  const small = (v) => (v === 'gec' ? glyph.gec : glyph.don);
  const words = { gec: 'pas geç', don: 'yön değiştir', '+2': 'iki çek' };
  const name = (card) => {
    if (card[0] === '*') return card === '*4' ? 'renk seç, dört çek' : 'renk seç';
    const q = colors[card[0]];
    const v = card.slice(1);
    return `${q.ad} ${q.sekil} ${words[v] ?? v}`;
  };
  const base = (fill) =>
    `<rect x="-100" y="-150" width="200" height="300" rx="17" fill="${paper}" stroke="#4c423a" stroke-width="1.6"/><rect x="-90" y="-140" width="180" height="280" rx="9" fill="${fill}"/>`;
  const quad = () =>
    Object.entries(colors)
      .map(([k, q], i) => {
        const x = i % 2;
        const y = i >> 1;
        const r = 9;
        const X = x ? 0 : -90;
        const Y = y ? 0 : -140;
        const d = [
          `M${X + r} ${Y}H${X + 90}V${Y + 140}H${X}V${Y + r}a${r} ${r} 0 0 1 ${r}-${r}z`,
          `M${X} ${Y}H${X + 90 - r}a${r} ${r} 0 0 1 ${r} ${r}V${Y + 140}H${X}z`,
          `M${X} ${Y}H${X + 90}V${Y + 140}H${X + r}a${r} ${r} 0 0 1-${r}-${r}z`,
          `M${X} ${Y}H${X + 90}V${Y + 140 - r}a${r} ${r} 0 0 1-${r} ${r}H${X}z`,
        ][i];
        return `<path d="${d}" fill="${q.c}"/><path d="${shape[k]}" transform="translate(${X + 45} ${Y + (y ? 86 : 54)}) scale(.52)" fill="${paper}"/>`;
      })
      .join('');
  const face = (card) => {
    if (card[0] === '*') {
      const four = card === '*4';
      return (
        base(ink) + quad() +
        `<g transform="rotate(${four ? 0 : 45})"><rect x="${four ? -47 : -25}" y="${four ? -34 : -25}" width="${four ? 94 : 50}" height="${four ? 68 : 50}" rx="7" fill="${paper}" stroke="${ink}" stroke-width="4"/></g>` +
        (four ? `<text class="sayi" y="19" font-size="56" text-anchor="middle" fill="${ink}">+4</text>` : `<circle r="9" fill="${ink}"/>`)
      );
    }
    const k = card[0];
    const v = card.slice(1);
    const q = colors[k];
    const action = v === 'gec' || v === 'don';
    const dy = { k: 9, m: 13, y: -1, s: 0 }[k];
    const corner = action
      ? `<g transform="translate(-65 -110) scale(.42)" fill="${q.on}">${small(v).replaceAll(ink, q.on)}</g>`
      : `<text class="sayi" x="-66" y="-95" font-size="${v.length > 1 ? 40 : 50}" text-anchor="middle" fill="${q.on}">${v}</text>`;
    const cornerShape = `<path d="${shape[k]}" transform="translate(-66 -68) scale(.23)" fill="${q.on}"/>`;
    const under = v === '6' || v === '9' ? `<path d="M-22 ${dy + 60}h44" stroke="${ink}" stroke-width="6" stroke-linecap="round" transform="scale(.86)"/>` : '';
    return (
      base(q.c) +
      `<path d="${shape[k]}" transform="scale(1.44)" fill="${paper}"/>` +
      (action
        ? `<g transform="translate(0 ${dy}) scale(1.12)" fill="${ink}">${small(v)}</g>`
        : `<text class="sayi" y="${dy + (v.length > 1 ? 29 : 39)}" font-size="${v.length > 1 ? 82 : 112}" text-anchor="middle" fill="${ink}">${v}</text>${under}`) +
      corner + cornerShape + `<g transform="rotate(180)">${corner}${cornerShape}</g>`
    );
  };
  /* Back: the four shapes woven in one tone. */
  const back = () => {
    let p = '';
    const keys = Object.keys(colors);
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5 - (r % 2); c++)
        p += `<path d="${shape[keys[(c + r) % 4]]}" transform="translate(${-72 + c * 36 + (r % 2) * 18} ${-114 + r * 38}) scale(.2)"/>`;
    return base('#27506b') + `<rect x="-83" y="-133" width="166" height="266" rx="5" fill="none" stroke="#dfe9ea" stroke-width="2"/><g fill="#dfe9ea">${p}</g>`;
  };
  const backs = back();
  M.kart = { colors, shape, face, back: () => backs, name, svg: (card, cls = '') => `<svg class="kart ${cls}" viewBox="-101 -151 202 302" aria-hidden="true">${card ? face(card) : backs}</svg>` };
})();
