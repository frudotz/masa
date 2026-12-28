/* Shared helpers: SVG strings, seeded random, small DOM tools. Classic script so the pages open from disk. */
window.M = {};
M.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
M.wait = (ms) => new Promise((r) => setTimeout(r, M.reduced ? Math.min(ms, 60) : ms));
M.$ = (s, r = document) => r.querySelector(s);
M.$$ = (s, r = document) => [...r.querySelectorAll(s)];
/** Small deterministic generator, only for hand-drawn wobble, grain and the demo dice. */
M.rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
M.n = (x) => Math.round(x * 100) / 100;
M.say = (text) => {
  const live = M.$('#canli');
  if (live) live.textContent = text;
};
addEventListener('DOMContentLoaded', () => {
  M.$$('[data-ac]').forEach((b) =>
    b.addEventListener('click', () => M.$('#' + b.dataset.ac).showModal()),
  );
  M.$$('dialog').forEach((d) =>
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-kapat]')) d.close();
    }),
  );
});
/** Turkish suffixes for names: Çağrı'da, Umut'un, Işıl'ı. */
M.ek = (name, kind) => {
  const vowels = [...name.toLocaleLowerCase('tr')].filter((c) => 'aeıioöuü'.includes(c));
  const v = vowels[vowels.length - 1] ?? 'e';
  const back = 'aıou'.includes(v);
  const last = name.toLocaleLowerCase('tr').at(-1);
  const open = 'aeıioöuü'.includes(last);
  const high = { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' }[v];
  if (kind === 'de') return `${name}'${'fstkçşhp'.includes(last) ? 't' : 'd'}${back ? 'a' : 'e'}`;
  if (kind === 'in') return `${name}'${open ? 'n' : ''}${high}n`;
  return `${name}'${open ? 'y' : ''}${high}`;
};
/** Menu button and settings sheet. Every game page calls this once. */
M.menu = (title) => {
  document.body.insertAdjacentHTML(
    'afterbegin',
    `<button class="menuac" data-ac="menu" aria-label="Menü"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20M2 12h20M2 19h20" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>
    <dialog id="menu" aria-labelledby="menubaslik"><div class="menu"><h2 id="menubaslik">${title}</h2><ul>
    <li><label>Ses<input type="checkbox" role="switch" checked></label></li>
    <li><label>Hareketleri azalt<input type="checkbox" role="switch"${M.reduced ? ' checked' : ''}></label></li>
    <li><a href="#" data-kapat>Nasıl oynanır?</a></li>
    <li><a href="mac-sonu.html">Pes et</a></li>
    <li><a href="oda.html">Masaya dön</a></li>
    <li><button data-kapat>Oyuna devam</button></li></ul></div></dialog><p id="canli" class="gizli" aria-live="polite"></p>`,
  );
  const calm = M.$$('#menu input')[1];
  calm.addEventListener('change', () => (M.reduced = calm.checked));
};
/** Enter and space work on SVG buttons. */
addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('svg [role=button]')) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
});
