<script module lang="ts">
  export interface TableSeat {
    readonly name: string;
    readonly role: 'host' | 'guest' | 'bot';
    readonly ready: boolean;
    readonly connected: boolean;
    readonly joining?: boolean;
    readonly isLocal: boolean;
  }
</script>

<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { shortName } from '../art/draw';
  import { raceColours } from '../art/race';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import GamePreview from './GamePreview.svelte';

  interface Props {
    gameId: string;
    seats: readonly TableSeat[];
    maxPlayers: number;
  }

  let { gameId, seats, maxPlayers }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  interface Chair {
    /** Middle of the chair and its turn. */
    readonly x: number;
    readonly y: number;
    readonly angle: number;
    /** Where the name lies on the table. */
    readonly nameX: number;
    readonly nameY: number;
  }
  /* The table is 620 by 520 units. Chairs go clockwise from the near side, as the turns do. */
  const near: Chair = { x: 310, y: 548, angle: 0, nameX: 310, nameY: 482 };
  const far: Chair = { x: 310, y: -28, angle: 180, nameX: 310, nameY: 42 };
  const left = (y: number): Chair => ({
    x: -28,
    y,
    angle: 90,
    nameX: 76,
    nameY: y,
  });
  const right = (y: number): Chair => ({
    x: 648,
    y,
    angle: 270,
    nameX: 544,
    nameY: y,
  });
  const chairs = $derived(
    maxPlayers <= 2
      ? [near, far]
      : maxPlayers <= 4
        ? gameId === 'batak'
          ? [near, right(260), far, left(260)]
          : [near, left(260), far, right(260)]
        : [near, left(370), left(150), far, right(150), right(370)],
  );
  const vinyl = { fill: '#2f6f73', dark: '#173f42', light: '#7db4b5' };
  const lookOf = (chair: number) =>
    gameId === 'race-board' ? raceColours[chair]! : vinyl;

  /** Two people sit opposite each other, also where four could. */
  const chairOf = (seat: number): number =>
    ['race-board', 'pisti', 'batak'].includes(gameId) &&
    seats.length === 2 &&
    maxPlayers === 4
      ? seat * 2
      : seat;
  const seated = $derived(
    chairs.map(
      (_, chair) =>
        seats.find((_seat, index) => chairOf(index) === chair) ?? null,
    ),
  );
  const nameOf = (seat: TableSeat) =>
    seat.isLocal ? t('roomSeatYou', { name: seat.name }) : seat.name;
  function stateOf(seat: TableSeat): string {
    if (!seat.connected)
      return t(seat.joining ? 'roomSeatJoining' : 'roomSeatAway');
    if (seat.role === 'bot') return t('roomSeatBot');
    return seat.ready ? '' : t('roomSeatNotReady');
  }
  const spoken = $derived(
    t('roomTableLabel', {
      people: seated
        .map((seat) =>
          seat
            ? [nameOf(seat), stateOf(seat)].filter(Boolean).join(' ')
            : t('roomSeatOpen'),
        )
        .join(', '),
    }),
  );
</script>

<div
  class={['stage', { crowded: maxPlayers > 4 }, gameId]}
  role="img"
  aria-label={spoken}
  data-testid="room-seats"
>
  <svg viewBox="-140 -140 900 800" aria-hidden="true">
    {#each chairs as { x, y, angle }, i (i)}
      {const look = $derived(lookOf(i))}
      <g
        transform="translate({x} {y}) rotate({angle})"
        fill="none"
        stroke-linecap="round"
      >
        {#if seated[i]}
          <rect
            x="-55"
            y="5"
            width="124"
            height="104"
            rx="26"
            fill="#1b2a27"
            opacity=".16"
          />
          <rect
            x="-60"
            y="-6"
            width="120"
            height="100"
            rx="24"
            fill={look.fill}
            stroke={look.dark}
            stroke-width="3"
          />
          <path
            d="M-44 14C-20 7 20 7 44 14"
            stroke={look.light}
            stroke-width="4"
          />
          <path
            d="M-66 92C-40 108 40 108 66 92"
            stroke="#2b3734"
            stroke-width="15"
          />
          <path
            d="M-64 90C-38 105 38 105 64 90"
            stroke="#7b8a86"
            stroke-width="4"
          />
        {:else}
          <g stroke="#46524f" stroke-width="3" stroke-dasharray="9 8">
            <rect
              x="-60"
              y="-34"
              width="120"
              height="100"
              rx="24"
              fill="#f4f6f3"
            />
            <path d="M-66 64C-40 80 40 80 66 64" />
          </g>
        {/if}
      </g>
    {/each}
    <rect
      x="8"
      y="16"
      width="620"
      height="520"
      rx="34"
      fill="#1b2a27"
      opacity=".22"
    />
    <rect width="620" height="520" rx="34" fill="#46524f" />
    <rect
      x="3"
      y="3"
      width="614"
      height="514"
      rx="31"
      fill="none"
      stroke="#a7b4b0"
      stroke-width="2.5"
    />
    <rect x="9" y="9" width="602" height="502" rx="26" fill="#a9cdc4" />
    {#each chairs as { nameX, nameY }, i (i)}
      {const seat = $derived(seated[i])}
      <g class="who" text-anchor="middle" fill="#16211f">
        {#if seat}
          {const state = $derived(stateOf(seat))}
          <text x={nameX} y={nameY + (state ? -4 : 8)} class="name">
            {shortName(seat.name, nameX === 310 ? 18 : 9)}
          </text>
          {#if state}<text x={nameX} y={nameY + 20} class="state">
              {state}
            </text>{/if}
        {:else}
          <text x={nameX} y={nameY + 8} class="name">{t('roomSeatEmpty')}</text>
        {/if}
      </g>
    {/each}
  </svg>
  <div class="thing">
    <GamePreview
      {gameId}
      fresh
      corners={seats.map((_, index) => chairOf(index))}
    />
  </div>
</div>

<style>
  .stage {
    position: relative;
  }
  svg {
    width: 100%;
    height: auto;
  }
  .thing {
    position: absolute;
    /* Between the names, in the middle of the table at 310, 262. */
    left: 50%;
    top: 50.2%;
    width: 38.5%;
    translate: -50% -50%;
    filter: drop-shadow(0 4px 4px rgb(18 50 43 / 0.3));
  }
  .fleet .thing {
    width: 52%;
  }
  .stage:is(.okey, .okey-101) .thing {
    width: 33%;
  }
  .color-cards .thing,
  .batak .thing,
  .pisti .thing {
    width: 34%;
  }
  .name {
    font:
      800 27px Asap,
      sans-serif;
    font-stretch: 88%;
  }
  .state {
    font:
      600 20px Asap,
      sans-serif;
  }
  @media (max-width: 760px) {
    .name {
      font-size: 32px;
    }
    .state {
      font-size: 26px;
    }
    .thing {
      width: 36%;
    }
  }
</style>
