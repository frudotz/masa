import { wobble } from './draw';

/* Wood drawn on a canvas once per look: long fibres, slow colour bands, a few pores. */

type Rgb = readonly [number, number, number];

/** `width` by `height` units of wood, painted at `scale` pixels per unit. */
function grain(
  seed: number,
  light: Rgb,
  dark: Rgb,
  width: number,
  height: number,
  scale: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.ceil(width * scale));
  const h = (canvas.height = Math.ceil(height * scale));
  const context = canvas.getContext('2d')!;
  const table = Array.from({ length: 512 }, wobble(seed));
  const smooth = (f: number) => f * f * (3 - 2 * f);
  const noise = (x: number) => {
    const i = Math.floor(x);
    const s = smooth(x - i);
    return table[i & 511]! * (1 - s) + table[(i + 1) & 511]! * s;
  };
  const noise2 = (x: number, y: number) => {
    const i = Math.floor(y);
    const s = smooth(y - i);
    return noise(x + i * 37.3) * (1 - s) + noise(x + (i + 1) * 37.3) * s;
  };
  const image = context.createImageData(w, h);
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const x = px / scale;
      const y = py / scale;
      const v = y + noise2(x / 260, y / 190) * 46;
      let t =
        0.5 * noise(v / 23) +
        0.3 * noise(v / 7 + 90) +
        0.2 * noise2(x / 70, y / 1.6);
      if (noise2(x / 26 + 200, y / 1.1) > 0.93) t += 0.22;
      t = Math.max(0, Math.min(1, t));
      const p = (py * w + px) * 4;
      for (let k = 0; k < 3; k++)
        image.data[p + k] = light[k]! + (dark[k]! - light[k]!) * t;
      image.data[p + 3] = 255;
    }
  context.putImageData(image, 0, 0);
  return canvas;
}

/**
 * The bare wooden board: a field of `field` units inside a mitred frame of `border` units.
 * The canvas is `field + 2 * border` units wide and is stretched under the drawing by CSS.
 */
export function paintBoard(
  canvas: HTMLCanvasElement,
  field: number,
  border: number,
  pixels: number,
): void {
  const side = field + 2 * border;
  canvas.width = canvas.height = pixels;
  const context = canvas.getContext('2d');
  if (!context) return;
  const unit = pixels / side;
  // The grain was tuned on a texture of 720 units across the field.
  const scale = (field * unit) / 720;
  const wood = grain(11, [226, 178, 116], [190, 134, 76], 720, 720, scale);
  const frame = grain(5, [122, 74, 42], [84, 47, 25], 720, 120, scale);
  context.scale(unit, unit);
  for (let i = 0; i < 4; i++) {
    context.save();
    context.translate(side / 2, side / 2);
    context.rotate((i * Math.PI) / 2);
    context.translate(-side / 2, -side / 2);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(side, 0);
    context.lineTo(side - border, border);
    context.lineTo(border, border);
    context.closePath();
    context.clip();
    context.drawImage(frame, 0, 0, side, side / 6);
    context.restore();
  }
  context.drawImage(wood, border, border, field, field);
}
