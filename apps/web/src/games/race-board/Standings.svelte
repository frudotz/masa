<script lang="ts">
  import { cornerOf, trackLength, type RaceView } from '@masa/game-race-board';
  import { pawnArt, raceColours, raceMarks } from '../../art/race';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import type { FinalProps } from '../types';

  let { view, names }: FinalProps<RaceView> = $props();

  /* The slots are the home cells of the board itself. */
  const rows = $derived(
    names
      .map((name, seat) => ({
        name,
        corner: cornerOf(seat, names.length),
        home: view.pawns[seat]!.filter((at) => at > trackLength).length,
        steps: view.pawns[seat]!.reduce((sum, at) => sum + at, 0),
        won: view.end?.winners.includes(seat) ?? false,
      }))
      .sort(
        (a, b) =>
          Number(b.won) - Number(a.won) || b.home - a.home || b.steps - a.steps,
      ),
  );
</script>

<ol>
  {#each rows as { name, corner, home } (corner)}
    <li>
      <svg class="pawn" viewBox="-34 -90 68 106" aria-hidden="true">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
        {@html pawnArt(corner)}
      </svg>
      <span class="name">{name}</span>
      <svg
        class="home"
        viewBox="0 0 132 34"
        role="img"
        aria-label={tLocale($preferences.locale, 'raceAtHome', {
          player: name,
          count: home,
        })}
      >
        {#each [0, 1, 2, 3] as i (i)}
          <circle
            cx={17 + i * 32}
            cy="17"
            r="12"
            fill={i < home ? raceColours[corner]!.fill : '#fff'}
            stroke="#16211f"
            stroke-width="2.5"
          />
          {#if i < home}
            <g
              transform="translate({17 + i * 32} 17) scale(.5)"
              fill={raceColours[corner]!.print}
            >
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
              {@html raceMarks[corner]}
            </g>
          {/if}
        {/each}
      </svg>
    </li>
  {/each}
</ol>

<style>
  li {
    display: grid;
    grid-template-columns: 30px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    font-size: 21px;
    font-weight: 700;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pawn {
    width: 26px;
    overflow: visible;
  }
  .home {
    width: 132px;
  }
  @media (max-width: 760px) {
    li {
      min-height: 36px;
      font-size: 19px;
    }
  }
</style>
