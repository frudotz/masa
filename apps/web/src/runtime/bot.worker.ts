import { chooseAction } from '@masa/game-okey-101';
import type { Okey101View } from '@masa/game-okey-101';

/* Works out a bot's move in 101 beside the page. It gets the projection of the bot's own seat. */
type Question = { readonly id: number; readonly view: Okey101View };

addEventListener('message', ({ data }: MessageEvent<Question>) => {
  postMessage({ id: data.id, action: chooseAction(data.view) });
});
