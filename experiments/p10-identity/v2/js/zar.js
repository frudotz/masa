/* A real die: a cube turned in 3D and drawn as SVG polygons, so it can rest at any angle and roll. */
(() => {
  const mul = (a, b) =>
    a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
  const rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
  const ry = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
  const rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
  const app = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  /* Faces: normal and the two in-plane axes. Opposite faces add up to seven. */
  const faces = {
    1: [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    6: [[0, 0, -1], [1, 0, 0], [0, -1, 0]],
    2: [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    5: [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    3: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    4: [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  };
  const o = 0.46;
  const pips = {
    1: [[0, 0]],
    2: [[-o, o], [o, -o]],
    3: [[-o, o], [0, 0], [o, -o]],
    4: [[-o, o], [o, -o], [-o, -o], [o, o]],
    5: [[-o, o], [o, -o], [-o, -o], [o, o], [0, 0]],
    6: [[-o, o], [o, -o], [-o, -o], [o, o], [0, o], [0, -o]],
  };
  /* Turn that brings each value to the top. */
  const up = {
    1: rx(0),
    6: rx(Math.PI),
    2: rx(-Math.PI / 2),
    5: rx(Math.PI / 2),
    3: ry(-Math.PI / 2),
    4: ry(Math.PI / 2),
  };
  const view = rx(-0.62);
  const paint = (m) => {
    const s = 30;
    const at = (v) => {
      const [x, y] = app(m, v);
      return [M.n(50 + x * s), M.n(50 - y * s)];
    };
    let out = '';
    for (const [value, [normal, u, w]] of Object.entries(faces)) {
      const nv = app(m, normal);
      if (nv[2] < 0.02) continue;
      const light = Math.max(0, nv[0] * -0.35 + nv[1] * 0.55 + nv[2] * 0.76);
      const tone = Math.round(196 + 58 * light);
      const fill = `rgb(${tone},${tone - 3},${tone - 13})`;
      const k = 0.84;
      const corner = (a, b) => at(normal.map((c, i) => c + (u[i] * a + w[i] * b) * k));
      const poly = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      out += `<polygon points="${poly.join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="9.4" stroke-linejoin="round"/>`;
      for (const [a, b] of pips[value]) {
        const c = at(normal.map((q, i) => q * 1.1 + u[i] * a + w[i] * b));
        const uu = app(m, u);
        const ww = app(m, w);
        const r = value === '1' ? 6.6 : 5.3;
        out += `<circle r="1" transform="matrix(${[uu[0] * r, -uu[1] * r, ww[0] * r, -ww[1] * r, c[0], c[1]].map(M.n).join(' ')})" fill="#1c1a19"/>`;
      }
    }
    return out;
  };
  const rest = (value) => mul(view, mul(rz(0.5), up[value]));
  M.die = (value) =>
    `<ellipse class="golge" cx="53" cy="78" rx="37" ry="14" fill="#000" opacity=".22"/><g class="kup">${paint(rest(value))}</g>`;
  /** Rolls the die drawn inside `svg` and stops on `value`. */
  M.roll = async (svg, value) => {
    const cube = M.$('.kup', svg);
    if (!M.reduced)
      await new Promise((done) => {
        const t0 = performance.now();
        const frame = (now) => {
          const t = Math.min(1, (now - t0) / 720);
          const left = (1 - t) ** 2.2;
          cube.innerHTML = paint(mul(view, mul(rz(0.5 + left * 5), mul(rx(left * 9), mul(ry(left * 7), up[value])))));
          const hop = Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 34;
          cube.setAttribute('transform', `translate(${M.n(-left * 40)} ${M.n(-hop)})`);
          if (t < 1) requestAnimationFrame(frame);
          else done();
        };
        requestAnimationFrame(frame);
      });
    cube.innerHTML = paint(rest(value));
    cube.removeAttribute('transform');
  };
})();
