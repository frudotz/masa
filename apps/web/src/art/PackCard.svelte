<script lang="ts">
  import { packArt, packBack, type PackFace } from './pack';

  interface Props {
    /** Null shows the back. */
    face: PackFace | null;
    /** Spoken name; without one the card is decoration. */
    label?: string | undefined;
  }

  let { face, label = undefined }: Props = $props();
</script>

<svg
  viewBox="-101 -141 202 282"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
  {@html face ? packArt(face) : packBack}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
    user-select: none;
    -webkit-user-select: none;
  }
</style>
