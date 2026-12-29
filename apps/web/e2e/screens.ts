/** Every address of the site with the element that shows it is ready. */
export const SCREENS = [
  { name: 'home', path: './', ready: 'screen-home' },
  { name: 'room', path: './play/checkers', ready: 'room-start' },
  {
    name: 'door',
    path: './j#M4SA7K2P.inviteSecretToken;g=color-cards',
    ready: 'door-form',
  },
  { name: 'race-board', path: './table/race-board', ready: 'race-die' },
  { name: 'backgammon', path: './table/backgammon', ready: 'tavla-board' },
  { name: 'checkers', path: './table/checkers', ready: 'checkers-board' },
  { name: 'chess', path: './table/chess', ready: 'chess-board' },
  { name: 'fleet', path: './table/fleet', ready: 'fleet-ready' },
  { name: 'color-cards', path: './table/color-cards', ready: 'cards-hand' },
  { name: 'result', path: './result', ready: 'screen-result' },
  { name: 'settings', path: './settings', ready: 'screen-settings' },
  { name: 'rules', path: './rules', ready: 'screen-rules' },
  { name: 'rules-chess', path: './rules/chess', ready: 'screen-rules' },
  {
    name: 'rules-cards',
    path: './rules/color-cards',
    ready: 'screen-rules',
  },
  { name: 'about', path: './about', ready: 'screen-about' },
  { name: 'error', path: './error/quota-exhausted', ready: 'screen-error' },
] as const;
