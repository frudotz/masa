<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    board: Snippet;
    /** The player across the table, and what they have taken. */
    far: Snippet;
    middle: Snippet;
    near: Snippet;
    /** What lies on the table under the board. */
    ground?: Snippet | undefined;
    root?: HTMLElement | undefined;
  }

  let {
    board,
    far,
    middle,
    near,
    ground = undefined,
    root = $bindable(),
  }: Props = $props();
</script>

<!-- Two players, a square board: far player, whose turn, near player. On upright screens around the board. -->
<div class="duel" bind:this={root}>
  {@render ground?.()}
  <div class="far">{@render far()}</div>
  <div class="board">{@render board()}</div>
  <div class="middle">{@render middle()}</div>
  <div class="near">{@render near()}</div>
</div>

<style>
  .duel {
    display: grid;
    grid-template-rows: auto 1fr auto;
    grid-template-columns:
      minmax(64px, 1fr)
      min(100dvh - 48px, 100vw - 330px)
      minmax(230px, 1fr);
    height: 100dvh;
    overflow: hidden;
  }
  .board {
    grid-row: 1 / 4;
    grid-column: 2;
    align-self: center;
  }
  .far,
  .middle,
  .near {
    grid-column: 3;
    min-width: 0;
    padding: 0 20px 0 32px;
  }
  .far {
    grid-row: 1;
    padding-top: 28px;
  }
  .middle {
    grid-row: 2;
    align-self: center;
    padding-block: 20px;
  }
  .near {
    grid-row: 3;
    padding-bottom: 28px;
  }
  @media (orientation: portrait) {
    .duel {
      grid-template-rows:
        60px minmax(50px, 0.5fr) auto minmax(50px, 0.5fr)
        minmax(150px, 1.4fr);
      grid-template-columns: 100%;
    }
    .far,
    .middle,
    .near,
    .board {
      grid-column: 1;
    }
    .far,
    .near {
      align-self: center;
      padding: 0 16px;
    }
    .far {
      grid-row: 2;
    }
    .board {
      grid-row: 3;
      justify-self: center;
      width: min(100vw, 100dvh - 310px);
    }
    .near {
      grid-row: 4;
    }
    .middle {
      grid-row: 5;
      align-self: start;
      padding: 10px 16px;
      overflow: hidden;
    }
  }
</style>
