<script lang="ts">
  import Card from '../art/Card.svelte';
  import type { CardFace } from '../art/cards';
  import CheckersBoard from '../art/CheckersBoard.svelte';
  import ChessBoard from '../art/ChessBoard.svelte';
  import { rackSide, shelf, type TileFace } from '../art/okey';
  import OkeyRack from '../art/OkeyRack.svelte';
  import OkeyTile from '../art/OkeyTile.svelte';
  import { openNotebook } from '../art/notebook';
  import RaceBoard, { type Pawn } from '../art/RaceBoard.svelte';
  import { piecesOf } from '../art/squares';
  import { checkersOf } from '../art/tavla';
  import TavlaBoard from '../art/TavlaBoard.svelte';

  interface Props {
    gameId: string;
    /** In the room nobody has moved yet. */
    fresh?: boolean;
    /** Race corners with a player. */
    corners?: readonly number[];
  }

  let { gameId, fresh = false, corners = [0, 1, 2, 3] }: Props = $props();

  const underWay = [
    [13, 42, 0, 28],
    [0, 9, 41, 20],
    [37, 0, 6, 0],
    [0, 25, 4, 43],
  ];
  const pawns: Pawn[] = $derived(
    corners.flatMap((corner) =>
      [0, 1, 2, 3].map((place) => ({
        id: `${corner}${place}`,
        corner,
        place,
        progress: fresh ? 0 : underWay[corner]![place]!,
      })),
    ),
  );
  const checkers = $derived(
    piecesOf(
      fresh
        ? '........wwwwwwwwwwwwwwww................bbbbbbbbbbbbbbbb........'
        : '.........ww.....w.w.w.w.w....bww.b..b..w.bbb.bb..b..b.bb........',
    ),
  );
  const chess = $derived(
    piecesOf(
      fresh
        ? 'RNBQKBNRPPPPPPPP................................pppppppprnbqkbnr'
        : 'R.BQR.K.PP...PP..BPP.NNP...........np...p.n.b..pbpp..pp.r..qr.k.',
    ),
  );
  /* From point 1 to 24, the cream player's checkers positive. */
  const tavla = $derived(
    checkersOf(
      fresh
        ? {
            board: [
              -2, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, -5, 5, 0, 0, 0, -3, 0, -5, 0, 0,
              0, 0, 2,
            ],
            bar: [0, 0],
            off: [0, 0],
          }
        : {
            board: [
              0, -1, 0, 2, 2, 4, 2, 2, 0, 0, 0, -3, 2, 0, 0, -2, -3, -2, -3, 0,
              -1, 0, 0, 1,
            ],
            bar: [0, 0],
            off: [0, 0],
          },
    ),
  );
  /* Row, place in quarters of a tile, colour and number. */
  const sorted: readonly (readonly [0 | 1, number, TileFace])[] = [
    [0, 0, { colour: 'red', number: 5 }],
    [0, 4, { colour: 'red', number: 6 }],
    [0, 8, { colour: 'red', number: 7 }],
    [0, 15, { colour: 'yellow', number: 11 }],
    [0, 19, { colour: 'blue', number: 11 }],
    [0, 23, { colour: 'black', number: 11 }],
    [1, 1, { colour: 'black', number: 1 }],
    [1, 5, { colour: 'black', number: 2 }],
    [1, 9, 'joker'],
    [1, 13, { colour: 'black', number: 4 }],
    [1, 22, { colour: 'blue', number: 9 }],
  ];
  const dealt = [7, 2, 9, 4, 10, 0, 5, 3, 8, 1, 6];
  const tiles = $derived(
    sorted.map(([row, x], i) => ({
      row,
      x,
      face: sorted[fresh ? dealt[i]! : i]![2],
    })),
  );
  const fan: readonly CardFace[] = [
    { colour: 'red', rank: 7 },
    { colour: 'green', rank: 'draw-two' },
    { colour: 'yellow', rank: 4 },
    { colour: 'blue', rank: 'reverse' },
    { colour: null, rank: 'wild' },
  ];
</script>

{#if gameId === 'race-board'}
  <RaceBoard {pawns} />
{:else if gameId === 'fleet'}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
  {@html openNotebook()}
{:else if gameId === 'chess'}
  <ChessBoard pieces={chess} last={fresh ? [] : [45, 35]} />
{:else if gameId === 'color-cards'}
  <span class="fan">
    {#each fan as face, i (i)}
      <span class="card" style:rotate="{(i - 2) * 11}deg"><Card {face} /></span>
    {/each}
  </span>
{:else if gameId === 'okey'}
  <span class="rack">
    <OkeyRack units={27} detail={520}>
      {#each tiles as { row, x, face }, i (i)}
        <span
          class="tile"
          style:top="calc(var(--t) * {row * shelf.pitch + shelf.above})"
          style:left="calc(var(--t) * {rackSide(27) + x / 4})"
        >
          <OkeyTile {face} />
        </span>
      {/each}
    </OkeyRack>
  </span>
{:else if gameId === 'backgammon'}
  <TavlaBoard checkers={tavla} detail={620} />
{:else}
  <CheckersBoard pieces={checkers} detail={420} />
{/if}

<style>
  .rack {
    display: block;
    container-type: inline-size;
  }
  .rack :global(> *) {
    --t: calc(100cqw / 6.79);
  }
  .tile {
    position: absolute;
    width: var(--t);
  }
  .fan {
    position: relative;
    display: block;
    aspect-ratio: 372 / 252;
  }
  .card {
    position: absolute;
    top: 9%;
    left: 32.5%;
    width: 35%;
    transform-origin: 50% 190%;
  }
</style>
