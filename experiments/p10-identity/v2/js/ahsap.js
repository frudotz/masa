/* Wood drawn on a canvas once per look: long fibres, slow colour bands, a few pores. No image files. */
M.wood = (seed, light, dark, w = 720, h = 720, across = false) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const r = M.rng(seed);
  const table = Array.from({ length: 512 }, r);
  const noise = (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    return table[i & 511] * (1 - s) + table[(i + 1) & 511] * s;
  };
  const noise2 = (x, y) => {
    const i = Math.floor(y);
    const f = y - i;
    const s = f * f * (3 - 2 * f);
    return noise(x + i * 37.3) * (1 - s) + noise(x + (i + 1) * 37.3) * s;
  };
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const along = across ? y : x;
      const side = across ? x : y;
      const bend = noise2(along / 260, side / 190) * 46;
      const v = side + bend;
      let t = 0.5 * noise(v / 23) + 0.3 * noise(v / 7 + 90) + 0.2 * noise2(along / 70, side / 1.6);
      if (noise2(along / 26 + 200, side / 1.1) > 0.93) t += 0.22;
      t = Math.max(0, Math.min(1, t));
      const p = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) image.data[p + k] = light[k] + (dark[k] - light[k]) * t;
      image.data[p + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  return c.toDataURL('image/jpeg', 0.86);
};
