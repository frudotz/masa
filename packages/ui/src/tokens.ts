export const focusOutlineOffset = '0.25rem';

export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];

export function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light';
}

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

export type ConnectionStatusKind =
  | 'direct'
  | 'relay'
  | 'manual'
  | 'local'
  | 'reconnecting'
  | 'paused'
  | 'quota-exhausted'
  | 'relay-disabled'
  | 'error';

export const STATUS_TONE_MAP: Record<ConnectionStatusKind, NoticeTone> = {
  direct: 'ok',
  relay: 'info',
  manual: 'info',
  local: 'ok',
  reconnecting: 'warn',
  paused: 'warn',
  'quota-exhausted': 'danger',
  'relay-disabled': 'warn',
  error: 'danger',
};
