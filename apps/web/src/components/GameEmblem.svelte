<script lang="ts">
  interface Props {
    kind: 'ring' | 'grid' | 'crown' | 'radar' | 'prism';
  }

  let { kind }: Props = $props();
</script>

<span class="game-emblem" aria-hidden="true">
  <svg viewBox="0 0 36 36" width="32" height="32" fill="none">
    {#if kind === 'ring'}
      <circle cx="18" cy="18" r="12" stroke="currentColor" stroke-width="2.4" />
      <circle cx="18" cy="6" r="3" fill="var(--accent-primary)" />
      <circle cx="30" cy="18" r="3" fill="var(--accent-secondary)" />
      <circle cx="18" cy="30" r="3" fill="var(--seat-coral)" />
      <circle cx="6" cy="18" r="3" fill="var(--seat-sky)" />
    {:else if kind === 'grid'}
      <rect
        x="5"
        y="5"
        width="26"
        height="26"
        rx="4"
        stroke="currentColor"
        stroke-width="2"
      />
      <rect x="7" y="7" width="11" height="11" fill="var(--bg-elevated)" />
      <rect x="18" y="18" width="11" height="11" fill="var(--bg-elevated)" />
      <circle cx="12.5" cy="12.5" r="3.6" fill="var(--accent-primary)" />
      <polygon
        points="23.5,19.5 27.5,23.5 23.5,27.5 19.5,23.5"
        fill="var(--accent-secondary)"
      />
    {:else if kind === 'crown'}
      <path
        d="M7 26h22l-2-13-5 5-4-8-4 8-5-5-2 13Z"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
        fill="var(--accent-primary)"
        fill-opacity="0.22"
      />
      <rect x="7" y="27" width="22" height="3" rx="1.5" fill="currentColor" />
    {:else if kind === 'radar'}
      <circle cx="18" cy="18" r="12" stroke="currentColor" stroke-width="1.8" />
      <circle
        cx="18"
        cy="18"
        r="6.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-dasharray="3 2"
      />
      <path d="M18 6v24M6 18h24" stroke="currentColor" stroke-width="1.3" />
      <circle cx="22.5" cy="13.5" r="2.6" fill="var(--accent-secondary)" />
    {:else}
      <polygon
        points="18,4 31,18 18,32 5,18"
        stroke="currentColor"
        stroke-width="2"
        fill="var(--accent-primary)"
        fill-opacity="0.18"
      />
      <polygon
        points="18,10 25,18 18,26 11,18"
        fill="var(--accent-secondary)"
      />
    {/if}
  </svg>
</span>

<style>
  .game-emblem {
    width: 2.75rem;
    height: 2.75rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-subtle);
    color: var(--text-primary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
</style>
