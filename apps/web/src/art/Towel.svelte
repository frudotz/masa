<script lang="ts">
  interface Props {
    width: number;
    height: number;
    /** Width of the striped ends; 1 is 64 pixels. */
    scale: number;
  }

  /* A flat-woven peştemal spread out as a tablecloth: plain cotton, striped at both ends. */
  let { width, height, scale }: Props = $props();
  const id = $props.id();
  const upright = $derived(height > width);
  const long = $derived(upright ? height : width);
  const wide = $derived(upright ? width : height);
  const stripes = [
    { at: 0, size: 5, colour: '#eadfc4' },
    { at: 9, size: 2.5, colour: '#eadfc4' },
    { at: 17, size: 27, colour: '#2c5a79' },
    { at: 28, size: 5, colour: '#1a3b54' },
    { at: 49, size: 3, colour: '#2c5a79' },
    { at: 57, size: 3, colour: '#2c5a79' },
  ];
</script>

<defs>
  <pattern id="{id}-weft" width="6" height="6" patternUnits="userSpaceOnUse">
    <path d="M0 1.500H3M3 4.500H6" stroke="#1b3e59" stroke-width="1" />
  </pattern>
</defs>
<rect {width} {height} fill="url(#{id}-weft)" />
<g transform={upright ? `translate(${width} 0) rotate(90)` : undefined}>
  {#each stripes as { at, size, colour } (at)}
    <path
      d="M{at * scale} 0h{size * scale}V{wide}h-{size * scale}zM{long -
        at * scale} 0h-{size * scale}V{wide}h{size * scale}z"
      fill={colour}
    />
  {/each}
</g>
