<script lang="ts">
  import { okeyFace, isOkey, type Okey101View } from '@masa/game-okey-101';
  import type { MessageKey } from '@masa/i18n';
  import { laidArt } from '../../art/okey';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { faceOfTile } from '../okey/names';
  import { laid, spread, type Cloth, type Lying } from './cloth';
  import { setName } from './names';

  interface Props {
    table: Okey101View['table'];
    names: readonly string[];
    /** Whose side is nearest. */
    me: number;
    cloth: Cloth;
    /** Rows that have just been laid or changed. */
    fresh?: readonly number[];
    /** Without names and words, for the last board. */
    quiet?: boolean;
  }

  /* All sets on the cloth, in front of the people who laid them. */
  let { table, names, me, cloth, fresh = [], quiet = false }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
  const wild = $derived(okeyFace(table.indicator));
  const sideOf = (owner: number) => (owner - me + 4) % 4;
  const place = $derived(
    spread(
      table.rows.map(({ tiles, owner }): Lying => [
        tiles.length,
        sideOf(owner),
      ]),
      cloth,
    ),
  );
  const owners = $derived(
    [0, 1, 2, 3].filter((seat) =>
      table.rows.some(({ owner }) => owner === seat),
    ),
  );
  const from = ['0 40px', '40px 0', '0 -40px', '-40px 0'];
  const rowArt = (tiles: readonly number[]) =>
    tiles
      .map(
        (tile, i) =>
          `<g transform="translate(${i * 100} 0)">${laidArt(faceOfTile(tile), isOkey(tile, wild))}</g>`,
      )
      .join('');
</script>

{#each owners as owner (owner)}
  <ul aria-label={t('okey101RowsOf', { player: names[owner]! })}>
    {#each table.rows as row, index (index)}
      {#if row.owner === owner}
        {const spot = $derived(place.spots[index]!)}
        <li
          class={{ fresh: fresh.includes(index) }}
          style:left="{spot.x}px"
          style:top="{spot.y}px"
          style:width="{row.tiles.length * place.tile}px"
          style:--from={from[sideOf(owner)]}
          data-row={index}
          data-owner={owner}
          data-tiles={row.tiles.join()}
          data-faces={row.faces.join()}
        >
          <svg
            viewBox="0 0 {row.tiles.length * 100} {laid.height * 100}"
            role={quiet ? undefined : 'img'}
            aria-label={quiet ? undefined : setName(t, row, wild)}
          >
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
            {@html rowArt(row.tiles)}
          </svg>
        </li>
      {/if}
    {/each}
  </ul>
{/each}

<style>
  li {
    position: absolute;
    filter: drop-shadow(0 1.5px 1px rgb(8 26 18 / 0.5));
    transition:
      left 0.16s,
      top 0.16s,
      width 0.16s;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
    user-select: none;
    -webkit-user-select: none;
  }
  .fresh {
    animation: laid 0.3s ease-out;
  }
  @keyframes laid {
    from {
      translate: var(--from);
    }
  }
</style>
