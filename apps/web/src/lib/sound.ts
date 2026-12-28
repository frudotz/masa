import { preferences } from './preferences/preferences';

/**
 * Small sounds of the things on the table, worked out from numbers when they are needed: no files,
 * no samples of others. Off until somebody turns them on. Nothing is created before the visitor has
 * pressed something, and there is no music.
 */

/** Something wooden that is struck: a few partials that die away. */
interface Wood {
  readonly at: number;
  readonly pitch: number;
  readonly decay: number;
  readonly loud: number;
}
/** Paper, card or pencil: filtered noise that glides from one pitch to another. */
interface Rub {
  readonly at: number;
  readonly from: number;
  readonly to: number;
  readonly length: number;
  readonly loud: number;
}

const wood = (
  at: number,
  pitch: number,
  decay: number,
  loud: number,
): Wood => ({
  at,
  pitch,
  decay,
  loud,
});
const rub = (
  at: number,
  from: number,
  to: number,
  length: number,
  loud: number,
): Rub => ({ at, from, to, length, loud });

const cross = [rub(0, 2400, 3300, 0.1, 0.5), rub(0.15, 3200, 2200, 0.11, 0.55)];

export const sounds = {
  /** The die hops about three times and rolls out. */
  die: [
    wood(0, 1050, 0.035, 0.34),
    wood(0.07, 1240, 0.03, 0.22),
    wood(0.24, 980, 0.035, 0.3),
    wood(0.31, 1310, 0.028, 0.18),
    wood(0.48, 1120, 0.03, 0.22),
    wood(0.56, 1260, 0.025, 0.14),
    wood(0.66, 1010, 0.03, 0.12),
  ],
  step: [wood(0, 540, 0.05, 0.26)],
  /** A pawn is hit and tumbles back to its yard. */
  knock: [
    wood(0, 210, 0.15, 0.6),
    wood(0.13, 430, 0.05, 0.24),
    wood(0.23, 390, 0.05, 0.16),
    wood(0.31, 410, 0.04, 0.1),
  ],
  home: [wood(0, 620, 0.12, 0.3), wood(0.11, 830, 0.16, 0.28)],
  piece: [wood(0, 310, 0.08, 0.46)],
  capture: [wood(0, 310, 0.08, 0.46), wood(0.09, 235, 0.11, 0.34)],
  /** Pencil on squared paper: a dot, a cross, a cross with a ring round the ship. */
  miss: [rub(0, 1700, 1300, 0.035, 0.6), wood(0, 720, 0.02, 0.14)],
  hit: cross,
  sunk: [...cross, rub(0.36, 1900, 3000, 0.34, 0.42)],
  card: [rub(0, 900, 2600, 0.08, 0.5), wood(0.07, 190, 0.04, 0.24)],
  deal: [rub(0, 1500, 3600, 0.06, 0.4)],
  /** Knuckles on the table: "tek kart". */
  knuckles: [wood(0, 185, 0.07, 0.52), wood(0.14, 185, 0.08, 0.56)],
  end: [
    wood(0, 392, 0.3, 0.26),
    wood(0.14, 523, 0.34, 0.26),
    wood(0.28, 659, 0.45, 0.24),
  ],
} as const satisfies Record<string, readonly (Wood | Rub)[]>;

export type SoundName = keyof typeof sounds;

const partials = [
  { ratio: 1, loud: 1, decay: 1 },
  { ratio: 2.42, loud: 0.4, decay: 0.55 },
  { ratio: 4.6, loud: 0.16, decay: 0.3 },
];

/** Puts one sound on the time line of `context`. */
export function strike(
  context: BaseAudioContext,
  noise: AudioBuffer,
  name: SoundName,
  start: number,
): void {
  const strokes: readonly (Wood | Rub)[] = sounds[name];
  for (const stroke of strokes) {
    const at = start + stroke.at;
    if ('pitch' in stroke) {
      for (const { ratio, loud, decay } of partials) {
        const tone = context.createOscillator();
        const level = context.createGain();
        const end = at + stroke.decay * decay * 2.5;
        tone.frequency.value = stroke.pitch * ratio;
        level.gain.setValueAtTime(0.0001, at);
        level.gain.linearRampToValueAtTime(
          stroke.loud * loud * 0.6,
          at + 0.002,
        );
        level.gain.exponentialRampToValueAtTime(0.0001, end);
        tone.connect(level).connect(context.destination);
        tone.start(at);
        tone.stop(end);
      }
      continue;
    }
    const source = context.createBufferSource();
    const band = context.createBiquadFilter();
    const level = context.createGain();
    const end = at + stroke.length;
    source.buffer = noise;
    band.type = 'bandpass';
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(stroke.from, at);
    band.frequency.linearRampToValueAtTime(stroke.to, end);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.linearRampToValueAtTime(stroke.loud, at + stroke.length / 4);
    level.gain.linearRampToValueAtTime(0.0001, end);
    source.connect(band).connect(level).connect(context.destination);
    source.start(at, Math.random() * 0.4);
    source.stop(end);
  }
}

export function makeNoise(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(
    1,
    context.sampleRate,
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

let on = false;
let touched = false;
let live: { context: AudioContext; noise: AudioBuffer } | null = null;

/** Only ever called from something the visitor pressed. */
async function wake(): Promise<void> {
  if (!on) return;
  try {
    if (!live) {
      const context = new AudioContext();
      live = { context, noise: makeNoise(context) };
    }
    if (live.context.state !== 'running') await live.context.resume();
  } catch {
    // No sound device: the game goes on without.
  }
}

/** Plays a sound, `after` seconds from now. Silent when off or when the browser does not let us. */
export function playSound(name: SoundName, after = 0): void {
  // A context that sleeps would play everything at once when it wakes.
  if (!on || live?.context.state !== 'running') return;
  strike(live.context, live.noise, name, live.context.currentTime + after);
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerup', 'click', 'keydown'])
    window.addEventListener(
      type,
      () => {
        touched = true;
        void wake();
      },
      { capture: true, passive: true },
    );

  let ready = false;
  preferences.subscribe(({ soundEnabled, hydrated }) => {
    const switchedOn = soundEnabled && !on;
    on = soundEnabled;
    if (!on) {
      void live?.context.close().catch(() => undefined);
      live = null;
    } else if (switchedOn && touched)
      // The switch answers with the sound of a piece; a stored choice says nothing.
      void wake().then(() => {
        if (ready) playSound('piece');
      });
    ready = hydrated;
  });
}
