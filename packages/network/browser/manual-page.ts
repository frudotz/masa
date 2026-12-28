import { webCryptoP256 } from '@masa/protocol';
import { ManualError, ManualSession } from '../src/manual';
import type { ManualOptions } from '../src/manual';
import { ToyGame } from '../test/toy';

let session: ManualSession;
let game: ToyGame | null = null;
const terms = {
  game: 'toy',
  rules: 1,
  settings: null,
  information: 'open',
} as const;
const options: ManualOptions = {
  game: (start, _seat, seats) => {
    if (start.game !== 'toy') return null;
    const ready = ToyGame.create(
      webCryptoP256(crypto.subtle).sha256,
      seats,
      () => 3,
    ).then((created) => (game = created));
    return {
      decide: async (...input) => (await ready).decide(...input),
      detail: (secret) => secret,
      check: async (...input) => (await ready).check(...input),
      apply: async (...input) => (await ready).apply(...input),
    };
  },
};

async function errorOf(work: () => Promise<unknown>) {
  try {
    await work();
    return null;
  } catch (error) {
    return error instanceof ManualError ? error.code : 'unknown';
  }
}

export const manual = {
  async host(size: number) {
    session = await ManualSession.host(options, size);
  },
  async guest(invite: string) {
    const joined = await ManualSession.guest(options, invite);
    session = joined.session;
    return joined.answer;
  },
  invite: (seat: number) => session.invite(seat),
  answer: (seat: number, code: string) => session.acceptAnswer(seat, code),
  checkAnswer: (seat: number, code: string) =>
    errorOf(() => session.acceptAnswer(seat, code)),
  checkInvite: (invite: string) =>
    errorOf(() => ManualSession.guest(options, invite)),
  confirm: () => session.confirmAnswerEntered(),
  start: () => session.start(terms),
  acceptStart: () => session.acceptStart(),
  close: () => session.close(),
  get state() {
    return session.getSnapshot();
  },
  get turn() {
    return game?.turn ?? null;
  },
  act: () => session.act({ type: 'roll' }),
};
Object.assign(globalThis, { manual });
