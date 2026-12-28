export const SEAT_SHAPES = [
  'circle',
  'diamond',
  'hexagon',
  'triangle',
  'square',
  'star',
] as const;
export type SeatShape = (typeof SEAT_SHAPES)[number];

export const SEAT_TONES = [
  'amber',
  'teal',
  'coral',
  'sky',
  'sage',
  'plum',
] as const;
export type SeatTone = (typeof SEAT_TONES)[number];

export type NoticeTone = 'info' | 'warn' | 'danger' | 'ok' | 'demo';
