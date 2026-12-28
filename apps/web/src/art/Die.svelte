<script lang="ts">
  import { dieArt } from './die';
  import { round } from './draw';

  interface Props {
    value: number;
    still?: boolean;
  }

  let { value, still = false }: Props = $props();

  let drawing = $state<string | null>(null);
  let shift = $state('');

  /** Throws the die; it comes to rest on `result`. */
  export function roll(result: number): Promise<void> {
    if (still) return Promise.resolve();
    return new Promise((done) => {
      const start = performance.now();
      const frame = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - start) / 720));
        const left = (1 - t) ** 2.2;
        const hop = Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * 34;
        drawing = dieArt(result, left);
        shift = `translate(${round(-left * 40)} ${round(-hop)})`;
        if (t < 1) {
          requestAnimationFrame(frame);
          return;
        }
        drawing = null;
        shift = '';
        done();
      };
      requestAnimationFrame(frame);
    });
  }
</script>

<svg viewBox="0 0 100 100" aria-hidden="true">
  <ellipse cx="53" cy="78" rx="37" ry="14" fill="#000" opacity=".22" />
  <g transform={shift}>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own drawing of numbers -->
    {@html drawing ?? dieArt(value)}
  </g>
</svg>

<style>
  svg {
    width: 100%;
    overflow: visible;
  }
</style>
