<script lang="ts">
  import { matchOf, type FleetView } from '@masa/game-fleet';
  import { cellSize, pen } from '../../art/notebook';
  import Sea from '../../art/Sea.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import type { FinalProps } from '../types';
  import { hullsOf, sunkHulls } from './sea';

  let { view, seat, names }: FinalProps<FleetView> = $props();

  /** A page is 400 wide; this many letters of the handwriting fit. */
  const seaTitle = (player: string) =>
    player.length <= 20
      ? tLocale($preferences.locale, 'fleetSea', { player })
      : seat === null
        ? player
        : tLocale($preferences.locale, 'fleetTheirs');

  const near = $derived(seat ?? 0);
  /* Both layouts are public once they are open. */
  const pages = $derived(
    [near, 1 - near].map((owner, i) => {
      const shots = matchOf(view).shots[1 - owner]!;
      const layout =
        view.openings[owner]?.layout ??
        (owner === seat ? view.own?.layout : undefined);
      return {
        owner,
        x: 48 + i * 480,
        title:
          owner === seat
            ? tLocale($preferences.locale, 'fleetMine')
            : seaTitle(names[owner]!),
        ships: layout ? hullsOf(layout) : [],
        sunk: sunkHulls(shots),
        shots: shots.map(({ cell, claim }) => ({
          cell,
          hit: claim === null ? null : claim !== 'miss',
        })),
      };
    }),
  );
  const grid =
    Array.from({ length: 23 }, (_, i) => `M${i * cellSize + 48} 0V560`).join(
      '',
    ) +
    Array.from({ length: 13 }, (_, i) => `M0 ${(i + 1) * cellSize}H976`).join(
      '',
    );
</script>

<svg viewBox="0 0 976 566" aria-hidden="true">
  <rect y="6" width="976" height="560" rx="8" fill="#24496b" />
  <rect x="2" width="972" height="560" rx="4" fill="#fdfdfb" />
  <path d={grid} stroke="#b4cbe4" stroke-width="1.7" />
  <path d="M470 0h18v560h-18z" fill="#33506b" opacity=".13" />
  <path d="M488 0V560" stroke="#33506b" stroke-width="2" opacity=".5" />
  {#each pages as { owner, x, title, ...sea } (owner)}
    <g transform="translate({x} 120)">
      <text
        x="0"
        y="-46"
        font-family="Patrick Hand"
        font-size="34"
        fill={pen.blue}
      >
        {title}
      </text>
      <Sea seed={5 + owner * 4} {...sea} />
    </g>
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
</style>
