<script lang="ts">
  import { rankOf, suitOf } from '@masa/game-batak';
  import { suitColours, suitShapes } from '../../art/pack';
  import { sorted } from './hand';

  /* A hand laid open: the cards of each suit overlap, so that only their corners show. */
  let { cards, label }: { cards: readonly number[]; label: string } = $props();
  const letters: Readonly<Record<number, string>> = {
    1: 'A',
    11: 'J',
    12: 'Q',
    13: 'K',
  };
  const rows = $derived.by(() => {
    const suits = new Map<ReturnType<typeof suitOf>, number[]>();
    for (const card of sorted(cards))
      suits.set(suitOf(card), [...(suits.get(suitOf(card)) ?? []), card]);
    return [...suits];
  });
</script>

<div class="open" role="img" aria-label={label} data-testid="batak-open">
  {#each rows as [suit, held] (suit)}
    <span class="suit" style:color={suitColours[suit]}>
      {#each held as card, i (card)}
        <span class="slip" data-open={card}>
          {letters[rankOf(card)] ?? rankOf(card)}
          {#if i === held.length - 1}
            <svg viewBox="-60 -60 120 120"><path d={suitShapes[suit]} /></svg>
          {/if}
        </span>
      {/each}
    </span>
  {/each}
</div>

<style>
  .open {
    display: grid;
    grid-template-columns: repeat(var(--columns, 1), auto);
    justify-content: center;
    justify-items: start;
    gap: 3px 10px;
    font-size: var(--slip, 18px);
  }
  .suit {
    display: flex;
    max-width: 100%;
  }
  .slip {
    display: flex;
    align-items: center;
    gap: 1px;
    min-width: 0.95em;
    height: 1.3em;
    margin-left: -1px;
    padding: 0 2px;
    border-left: 1px solid #56604f;
    border-radius: 3px 0 0 0;
    background: #fffdf4;
    font-weight: 800;
    font-stretch: 80%;
    line-height: 1;
    letter-spacing: -0.04em;
  }
  .slip:first-child {
    border-left-color: transparent;
  }
  .slip:last-child {
    border-radius: 3px 3px 0 0;
  }
  svg {
    width: 0.72em;
    height: 0.72em;
  }
  path {
    fill: currentColor;
  }
</style>
