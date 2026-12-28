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
