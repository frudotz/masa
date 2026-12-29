import { rackTall, rackWidth } from '../../art/okey';
import { narrow } from '../okey/rack';
import type { Size } from './cloth';

/*
 * The plan of the table for a window. Every thing has a box of its own, so that a test can say that
 * none lies on another, or under the buttons of the menu and the chat in the upper left corner.
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Space {
  /** Held upright, lying on its long side with little height, or a large screen. */
  readonly kind: 'tall' | 'low' | 'wide';
  /** Length of a shelf in quarters of a tile, and the number of shelves. */
  readonly units: number;
  readonly shelves: number;
  /** Width of a tile on the rack, in the two corners that this player uses, and in the others. */
  readonly tile: number;
  readonly near: number;
  readonly away: number;
  readonly rack: Box;
  /** The buttons that sort, and those that lay. On a tall screen both share a line. */
  readonly tools: Box;
  readonly calls: Box;
  readonly status: Box;
  /** The laid sets. */
  readonly cloth: Box;
  readonly core: Size;
  readonly head: number;
  readonly largest: number;
  /** By place after the own seat: own corner, right, opposite, left. */
  readonly corners: readonly [Box, Box, Box, Box];
  readonly pile: Box;
  readonly indicator: Box;
  /** The slip of paper with the own points. */
  readonly slip: Box;
  /** Name of the player opposite, and their rack if there is room to see it. */
  readonly name: Box;
  readonly far: Box | null;
  readonly sides: readonly [left: Box, right: Box] | null;
}

/** Menu and chat, which the page puts there. */
export const taken: Box = { x: 0, y: 0, w: 108, h: 58 };
export const long = 56;
const none: Size = { w: 0, h: 0 };
const corner = (tile: number) => ({ w: tile * 1.12, h: tile * 1.56 });
/** Four stacks of five, as wide as `pileArt` draws them. */
const pileShape = 416 / 194;

export function plan(W: number, H: number): Space {
  if (H > W) return tall(W, H);
  return H < 560 ? low(W, H) : wide(W, H);
}

function tall(W: number, H: number): Space {
  const phone = W < 590;
  const units = phone ? narrow : long;
  const shelves = phone ? 3 : 2;
  const tile = Math.min(
    (W - 1) / rackWidth(units),
    (0.34 * H) / rackTall(shelves),
    84,
  );
  const side = phone ? 6 : 16;
  const near = Math.min(Math.max(39.3, 0.105 * W), 66);
  const away = Math.min(Math.max(30, 0.08 * W), 52);
  const [nc, ac] = [corner(near), corner(away)];
  const rackW = tile * rackWidth(units);
  const rackH = tile * rackTall(shelves);
  const rack = { x: (W - rackW) / 2, y: H - rackH - 7, w: rackW, h: rackH };
  const tools = { x: side, y: rack.y - 52, w: 0.45 * W - side, h: 46 };
  const calls = { x: 0.45 * W, y: tools.y, w: 0.55 * W - side, h: 46 };
  const y = tools.y - nc.h - 7;
  const pileH = Math.min(nc.h * 0.86, (W * 0.3) / pileShape);
  const pileW = pileH * pileShape;
  const slipW = Math.min(Math.max(50, 0.15 * W), 84);
  // Corner, pile, indicator, slip, corner: the same space between all of them.
  const gap = (W - 2 * side - 2 * nc.w - pileW - near - slipW) / 4;
  const middle = (h: number) => y + (nc.h - h) / 2;
  const pile = {
    x: side + nc.w + gap,
    y: middle(pileH),
    w: pileW,
    h: pileH,
  };
  const indicator = {
    x: pile.x + pileW + gap,
    y: middle(near * 1.46),
    w: near,
    h: near * 1.46,
  };
  const slip = {
    x: indicator.x + near + gap,
    y: middle(nc.h * 0.9),
    w: slipW,
    h: nc.h * 0.9,
  };
  const status = { x: 8, y: y - 60, w: W - 16, h: 58 };
  const top = Math.max(taken.h, ac.h + 8) + 4;
  const head = phone ? 20 : 26;
  return {
    kind: 'tall',
    units,
    shelves,
    tile,
    near,
    away,
    rack,
    tools,
    calls,
    status,
    cloth: { x: 8, y: top, w: W - 16, h: status.y - top - 4 },
    core: none,
    head,
    largest: phone ? 30 : 44,
    corners: [
      { x: W - side - nc.w, y, ...nc },
      { x: W - side - ac.w, y: 6, ...ac },
      { x: taken.w + 4, y: 6, ...ac },
      { x: side, y, ...nc },
    ],
    pile,
    indicator,
    slip,
    name: {
      x: taken.w + ac.w + 10,
      y: 6,
      w: W - taken.w - 2 * ac.w - side - 16,
      h: ac.h,
    },
    far: null,
    sides: null,
  };
}

function low(W: number, H: number): Space {
  const beside = Math.max(84, 0.11 * W);
  const units = W < 800 ? 52 : long;
  const tile = Math.min(
    (W - 2 * beside - 8) / rackWidth(units),
    (0.42 * H) / rackTall(2),
  );
  const rackW = tile * rackWidth(units);
  const rackH = tile * rackTall(2);
  const rack = { x: (W - rackW) / 2, y: H - rackH - 6, w: rackW, h: rackH };
  const near = 40;
  const away = 30;
  const [nc, ac] = [corner(near), corner(away)];
  const y = rack.y - nc.h - 5;
  const pileH = 52;
  const pileW = pileH * pileShape;
  const middle = (h: number) => y + (nc.h - h) / 2;
  const pile = { x: 10 + nc.w + 14, y: middle(pileH), w: pileW, h: pileH };
  const indicator = {
    x: pile.x + pileW + 14,
    y: middle(near * 1.46),
    w: near,
    h: near * 1.46,
  };
  const slip = {
    x: W - 10 - nc.w - 14 - 56,
    y: middle(54),
    w: 56,
    h: 54,
  };
  const x = indicator.x + near + 14;
  const cloth = {
    x: taken.w + 6,
    y: 25,
    w: W - taken.w - ac.w - 28,
    h: y - 25 - 5,
  };
  return {
    kind: 'low',
    units,
    shelves: 2,
    tile,
    near,
    away,
    rack,
    tools: { x: 4, y: rack.y, w: rack.x - 8, h: rackH },
    calls: { x: rack.x + rackW + 4, y: rack.y, w: rack.x - 8, h: rackH },
    status: { x, y, w: slip.x - x - 10, h: nc.h },
    cloth,
    core: none,
    head: 19,
    largest: 28,
    corners: [
      { x: W - 10 - nc.w, y, ...nc },
      { x: W - 10 - ac.w, y: 8, ...ac },
      { x: 14, y: taken.h + 2, ...ac },
      { x: 10, y, ...nc },
    ],
    pile,
    indicator,
    slip,
    name: { x: cloth.x, y: 2, w: cloth.w, h: 21 },
    far: null,
    sides: null,
  };
}

function wide(W: number, H: number): Space {
  const beside = Math.min(Math.max(110, 0.115 * W), 170);
  const tile = Math.min(
    (W - 2 * beside - 12) / rackWidth(long),
    (0.265 * H) / rackTall(2),
    92,
  );
  const rackW = tile * rackWidth(long);
  const rackH = tile * rackTall(2);
  const rack = { x: (W - rackW) / 2, y: H - rackH - 10, w: rackW, h: rackH };
  const near = Math.min(Math.max(44, 0.85 * tile), 74);
  const nc = corner(near);
  const field = rack.y - 6;
  const strip = Math.min(Math.max(26, 0.03 * W), 46);
  const column = Math.max(taken.w, strip + 20 + near * 0.4);
  const farW = Math.min(0.3 * W, 400);
  const farH = farW * 0.135;
  const status = {
    x: column + 8,
    y: field - 58,
    w: W - 2 * column - 16,
    h: 56,
  };
  const cloth = {
    x: column + 8,
    y: 10 + farH + 32,
    w: W - 2 * column - 16,
    h: status.y - farH - 48,
  };
  const pileH = Math.min(near * 1.45, 0.2 * cloth.h);
  const pileW = pileH * pileShape;
  const core = {
    w: pileW + 22 + near + 28,
    h: Math.max(pileH, near * 1.46) + 14,
  };
  const middle = cloth.y + cloth.h / 2;
  const pileX = W / 2 - (pileW + 22 + near) / 2;
  const y = field - nc.h;
  const upper = taken.h + 6;
  const room = y - upper - nc.h - 24;
  const sideH = Math.min(strip / 0.135, room);
  const sideW = sideH * 0.135;
  const sideY = upper + nc.h + 12 + (room - sideH) / 2;
  const inset = 16;
  return {
    kind: 'wide',
    units: long,
    shelves: 2,
    tile,
    near,
    away: near,
    rack,
    tools: { x: 8, y: rack.y, w: rack.x - 16, h: rackH },
    calls: {
      x: rack.x + rackW + 8,
      y: rack.y,
      w: rack.x - 16,
      h: rackH * 0.62,
    },
    status,
    cloth,
    core,
    head: 28,
    largest: Math.min(0.036 * W, 50),
    corners: [
      { x: W - inset - nc.w, y, ...nc },
      { x: W - inset - nc.w, y: upper, ...nc },
      { x: inset, y: upper, ...nc },
      { x: inset, y, ...nc },
    ],
    pile: { x: pileX, y: middle - pileH / 2, w: pileW, h: pileH },
    indicator: {
      x: pileX + pileW + 22,
      y: middle - near * 0.73,
      w: near,
      h: near * 1.46,
    },
    slip: {
      x: rack.x + rackW + (rack.x - Math.min(92, rack.x - 24)) / 2,
      y: rack.y + rackH * 0.65,
      w: Math.min(92, rack.x - 24),
      h: rackH * 0.35,
    },
    name: { x: cloth.x, y: 10 + farH + 3, w: cloth.w, h: 26 },
    far: { x: (W - farW) / 2, y: 8, w: farW, h: farH },
    sides: [
      { x: 10, y: sideY, w: sideW, h: sideH },
      { x: W - 10 - sideW, y: sideY, w: sideW, h: sideH },
    ],
  };
}
