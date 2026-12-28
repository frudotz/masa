import {
  chooseAction,
  duty,
  fleet,
  matchOf,
  opens,
  placeFleet,
  type FleetAction,
  type FleetState,
  type FleetView,
  type Layout,
  type Secret,
} from '@masa/game-fleet';
import { fleetCommitment, webCryptoP256 } from '@masa/protocol';
import type { MatchFeed } from '../feed';
import { randomBelow } from '../random';
import { playLocally, type LocalOptions } from './local-match';

const { sha256 } = webCryptoP256(crypto.subtle);
const secretHex = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

type Intent =
  FleetAction | { readonly type: 'place'; readonly layout?: Layout };

export function start(options: LocalOptions): MatchFeed {
  const match = secretHex();
  const commitment = (seat: number, layout: Layout, salt: string) =>
    fleetCommitment(sha256, match, seat, layout, salt);
  const secrets: Secret[] = [];

  return playLocally(
    {
      module: fleet,
      init: () => null,
      // Like the online runtime: the table says where the ships lie, the device seals it.
      async translate(input, seat) {
        const intent = input as Intent;
        if (intent?.type !== 'place') return intent;
        const layout = intent.layout ?? placeFleet(randomBelow);
        const salt = secretHex();
        secrets[seat] = { layout, salt };
        return {
          type: 'commit',
          commitment: await commitment(seat, layout, salt),
        };
      },
      facts(state: FleetState, action: FleetAction, seat: number) {
        if (action.type === 'commit') return secrets[seat] ?? null;
        if (action.type === 'reveal')
          return opens(commitment, state, seat, action.layout, action.salt);
        return null;
      },
      bot: (view: FleetView, player: string): Intent | null => {
        const { phase, seats } = duty(matchOf(view));
        return phase === 'placing' && seats.includes(view.seat!)
          ? { type: 'place' }
          : chooseAction(view, player);
      },
      due: (state: FleetState) => duty(state).seats,
      pause: (state: FleetState) =>
        ({ placing: 900, fire: 900, answer: 350, opening: 350, over: null })[
          duty(state).phase
        ],
    },
    options,
  );
}
