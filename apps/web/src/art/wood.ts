import { wobble } from './draw';
import { inlays, type TavlaShape } from './tavla';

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

/** The open Tavla box: walnut rails, two trays, and the points let in with two other woods. */
export function paintTavla(
  canvas: HTMLCanvasElement,
  shape: TavlaShape,
  pixels: number,
): void {
  const { width, height, trays, top, bottom } = shape;
  canvas.width = pixels;
  canvas.height = Math.round((pixels * height) / width);
  const context = canvas.getContext('2d');
  if (!context) return;
  const unit = pixels / width;
  const deep = bottom - top;
  const rail = grain(5, [122, 74, 42], [84, 47, 25], 760, 150, unit);
  const tray = grain(23, [196, 124, 72], [156, 88, 46], 600, deep, unit * 0.8);
  const veneer = {
    light: grain(31, [240, 213, 163], [213, 175, 118], 460, 320, unit),
    dark: grain(37, [104, 58, 36], [68, 35, 20], 460, 320, unit),
  };
  context.scale(unit, unit);

  // Upright rails run up and down, the others lie across, mitred at the corners.
  context.fillStyle = '#5f361d';
  context.fillRect(0, 0, width, height);
  const across = (y: number, h: number) =>
    context.drawImage(rail, 0, 0, rail.width, rail.height, 0, y, width, h);
  const along = (x: number, w: number) => {
    context.save();
    context.translate(x + w, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(rail, 0, 0, rail.width, rail.height, 0, 0, height, w);
    context.restore();
  };
  across(0, top);
  across(bottom, height - bottom);
  along(trays[1] - shape.hinge, shape.hinge);
  if (trays[0] > 0) along(0, trays[0]);
  const right = trays[1] + 600;
  along(right, width - right);

  for (const [i, x] of trays.entries()) {
    context.save();
    context.translate(i === 0 ? x : x + 600, top);
    context.scale(i === 0 ? 1 : -1, 1);
    context.drawImage(tray, 0, 0, 600, deep);
    context.restore();
  }
  for (const [i, { x, base, tip, dark }] of inlays(shape).entries()) {
    const wood = dark ? veneer.dark : veneer.light;
    context.save();
    context.beginPath();
    context.moveTo(x + 3, base);
    context.lineTo(x + 50, tip);
    context.lineTo(x + 97, base);
    context.closePath();
    context.clip();
    // The grain runs from the rail to the tip; every point is cut from another place.
    context.translate(x + 100, Math.min(base, tip));
    context.rotate(Math.PI / 2);
    const from = (((i * 7) % 12) / 12) * 0.68 * wood.height;
    context.drawImage(
      wood,
      0,
      from,
      wood.width,
      wood.height * 0.32,
      0,
      0,
      Math.abs(tip - base),
      100,
    );
    context.restore();
  }
}

/** A plank of the varnished beech that Okey racks are made of. */
export function paintPlank(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  pixels: number,
  seed = 43,
): void {
  const plank = grain(
    seed,
    [186, 112, 60],
    [146, 80, 40],
    width,
    height,
    pixels / width,
  );
  canvas.width = plank.width;
  canvas.height = plank.height;
  canvas.getContext('2d')?.drawImage(plank, 0, 0);
}
