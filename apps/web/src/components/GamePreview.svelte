<script lang="ts">
  import Card from '../art/Card.svelte';
  import type { CardFace } from '../art/cards';
  import CheckersBoard from '../art/CheckersBoard.svelte';
  import ChessBoard from '../art/ChessBoard.svelte';
  import { rackSide, shelf, type TileFace } from '../art/okey';
  import OkeyRack from '../art/OkeyRack.svelte';
  import OkeyTile from '../art/OkeyTile.svelte';
  import { openNotebook } from '../art/notebook';
  import type { PackFace } from '../art/pack';
  import PackCard from '../art/PackCard.svelte';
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
  /* A pile somebody is about to take: a jack goes on everything. In the room it has just been dealt. */
  const heap: readonly {
    readonly face: PackFace | null;
    readonly x: number;
    readonly y: number;
    readonly turn: number;
  }[] = $derived(
    fresh
      ? [
          { face: null, x: 25, y: 9, turn: -9 },
          { face: null, x: 35, y: 5, turn: 7 },
          { face: null, x: 30, y: 8, turn: -2 },
          { face: { suit: 'diamonds', rank: 10 }, x: 33, y: 7, turn: 4 },
        ]
      : [
          { face: null, x: 14, y: 10, turn: -16 },
          { face: { suit: 'clubs', rank: 2 }, x: 21, y: 4, turn: -7 },
          { face: { suit: 'hearts', rank: 12 }, x: 29, y: 9, turn: 6 },
          { face: { suit: 'spades', rank: 7 }, x: 33, y: 5, turn: -4 },
          { face: { suit: 'hearts', rank: 11 }, x: 51, y: 10, turn: 13 },
        ],
  );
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
{:else if gameId === 'batak'}
  <span class="fan">
    {#each ['spades', 'hearts', 'clubs', 'diamonds', 'diamonds'] as suit, i (i)}
      <span class="card" style:rotate="{(i - 2) * 10}deg">
        <PackCard
          face={{ suit: suit as PackFace['suit'], rank: [1, 13, 1, 13, 1][i]! }}
        />
      </span>
    {/each}
  </span>
{:else if gameId === 'pisti'}
  <span class="fan">
    {#each heap as { face, x, y, turn }, i (i)}
      <span
        class="lying"
        style:left="{x}%"
        style:top="{y}%"
        style:rotate="{turn}deg"
      >
        <PackCard {face} />
      </span>
    {/each}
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
  .lying {
    position: absolute;
    width: 37%;
  }
  .card {
    position: absolute;
    top: 9%;
    left: 32.5%;
    width: 35%;
    transform-origin: 50% 190%;
  }
</style>
