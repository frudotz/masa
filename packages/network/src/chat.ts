import type { RoomView } from '@masa/lobby';
import type { Item } from './packet';

export type ChatLine = {
  readonly seat: number;
  readonly name: string;
  readonly text: string;
};
export const CHAT = 3;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function chatText(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400) return null;
  const clean = value
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, '')
    .trim();
  return clean && [...clean].length <= 200 ? clean : null;
}

// A batch in flight during an admission or a reconnect must not reach the new occupant.
function audience(view: RoomView) {
  return view.seats
    .filter(
      (s) =>
        s.online &&
        (!view.match.epoch || view.match.epoch.members.includes(s.seat)),
    )
    .map((s) => [s.seat, s.connection] as const)
    .sort(([a], [b]) => a - b);
}

/** Only the hub may forward somebody else's words. No name travels on this wire. */
export class Chat {
  private readonly recent = new Map<number, number[]>();

  accept(
    view: RoomView,
    from: number,
    input: Item | string,
    now: number,
    send: (seat: number, item: Item) => boolean,
  ): ChatLine | null {
    const { you, hub } = view;
    const members = audience(view);
    let seat = you;
    let text: string | null;
    if (typeof input === 'string') {
      if (from !== you) return null;
      text = chatText(input);
    } else {
      if (input[0] !== CHAT || input.length > 1100 || from === you) return null;
      try {
        const data: unknown = JSON.parse(decoder.decode(input.subarray(1)));
        if (
          !Array.isArray(data) ||
          data.length !== 3 ||
          !Number.isInteger(data[0])
        )
          return null;
        seat = data[0] as number;
        if (seat === you || (you === hub ? seat !== from : from !== hub))
          return null;
        text = chatText(data[1]);
        if (
          !text ||
          data[1] !== text ||
          JSON.stringify(data[2]) !== JSON.stringify(members)
        )
          return null;
      } catch {
        return null;
      }
    }
    if (
      !text ||
      ![seat, you, hub].every((id) => members.some(([s]) => s === id))
    )
      return null;
    const times = (this.recent.get(seat) ?? []).filter(
      (at) => now - at < 10_000,
    );
    if (times.length >= 4) return null;
    const item = encoder.encode(
      String.fromCharCode(CHAT) + JSON.stringify([seat, text, members]),
    );
    let sent = false;
    if (you === hub || seat === you) {
      for (const [id] of members) {
        if (id !== you && id !== seat && (you === hub || id === hub))
          sent = send(id, item) || sent;
      }
    }
    if (seat === you && !sent) return null;
    this.recent.set(seat, [...times, now]);
    return { seat, name: view.seats.find((s) => s.seat === seat)!.name, text };
  }
}
