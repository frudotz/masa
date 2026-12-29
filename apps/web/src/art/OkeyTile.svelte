<script lang="ts">
  import { tileArt, tileBack, type TileFace } from './okey';

  interface Props {
    /** Null shows the blank side. */
    face: TileFace | null;
    /** This is the okey of the hand. */
    wild?: boolean;
    /** Spoken name; without one the tile is decoration. */
    label?: string | undefined;
  }

  let { face, wild = false, label = undefined }: Props = $props();
</script>

<svg
  viewBox="-50 -73 100 146"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
  {@html face ? tileArt(face, wild) : tileBack}
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
    overflow: visible;
    user-select: none;
    -webkit-user-select: none;
  }
</style>
