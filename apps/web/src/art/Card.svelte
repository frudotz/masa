<script lang="ts">
  import { cardArt, cardBack, type CardColour, type CardFace } from './cards';

  interface Props {
    /** Null shows the back. */
    face: CardFace | null;
    /** The colour named with a joker. */
    chosen?: CardColour | null;
    /** Spoken name; without one the card is decoration. */
    label?: string | undefined;
  }

  let { face, chosen = null, label = undefined }: Props = $props();
</script>

<svg
  viewBox="-101 -151 202 302"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
  {@html face ? cardArt(face, chosen) : cardBack}
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
    overflow: visible;
  }
</style>
