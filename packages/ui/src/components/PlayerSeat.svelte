<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { SeatShape, SeatTone } from '../tokens';

  interface Props {
    name: string;
    roleLabel?: string | undefined;
    statusLabel?: string | undefined;
    statusTone?: 'ok' | 'warn' | 'danger' | 'neutral';
    shape?: SeatShape;
    tone?: SeatTone;
    empty?: boolean;
    isLocal?: boolean;
    localTag?: string | undefined;
    compact?: boolean;
    activeTurn?: boolean;
    testId?: string | undefined;
    action?: Snippet | undefined;
  }

  let {
    name,
    roleLabel = undefined,
    statusLabel = undefined,
    statusTone = 'neutral',
    shape = 'circle',
    tone = 'amber',
    empty = false,
    isLocal = false,
    localTag = undefined,
    compact = false,
    activeTurn = false,
    testId = undefined,
    action = undefined,
  }: Props = $props();
</script>

<div
  class={[
    'ui-seat',
    empty ? 'ui-seat-empty' : '',
    compact ? 'ui-seat-compact' : '',
    activeTurn ? 'ui-seat-active' : '',
  ]}
  data-testid={testId}
>
  <div
    class={[
      'ui-seat-emblem',
      empty ? 'ui-seat-emblem-empty' : `ui-tone-${tone}`,
    ]}
    aria-hidden="true"
  >
    <svg viewBox="0 0 28 28" width="24" height="24" fill="none">
      {#if empty}
        <circle
          cx="14"
          cy="14"
          r="9"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-dasharray="3 3"
        />
      {:else if shape === 'diamond'}
        <polygon points="14,3 25,14 14,25 3,14" fill="currentColor" />
      {:else if shape === 'hexagon'}
        <polygon
          points="14,3 23.5,8.5 23.5,19.5 14,25 4.5,19.5 4.5,8.5"
          fill="currentColor"
        />
      {:else if shape === 'triangle'}
        <polygon points="14,3 25,23 3,23" fill="currentColor" />
      {:else if shape === 'square'}
        <rect x="4" y="4" width="20" height="20" rx="3" fill="currentColor" />
      {:else if shape === 'star'}
        <polygon
          points="14,2.5 17.5,10 25.5,11 19.5,16.6 21,24.5 14,20.5 7,24.5 8.5,16.6 2.5,11 10.5,10"
          fill="currentColor"
        />
      {:else}
        <circle cx="14" cy="14" r="10" fill="currentColor" />
      {/if}
    </svg>
  </div>

  <div class="ui-seat-info">
    <div class="ui-seat-name-row">
      <span class="ui-seat-name">{name}</span>
      {#if isLocal && localTag}
        <span class="ui-seat-pill ui-seat-pill-local">{localTag}</span>
      {/if}
      {#if roleLabel}
        <span class="ui-seat-pill">{roleLabel}</span>
      {/if}
    </div>
    {#if statusLabel}
      <span class={['ui-seat-status', `ui-seat-status-${statusTone}`]}>
        {statusLabel}
      </span>
    {/if}
  </div>

  {#if action}
    <div class="ui-seat-action">
      {@render action()}
    </div>
  {/if}
</div>

<style>
  .ui-seat {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.8rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-subtle);
    min-width: 0;
  }

  .ui-seat-compact {
    padding: 0.45rem 0.65rem;
    gap: 0.55rem;
  }

  .ui-seat-empty {
    border-style: dashed;
    background-color: transparent;
  }

  .ui-seat-active {
    border-color: var(--accent-primary);
    box-shadow: inset 0 0 0 1px var(--accent-primary);
  }

  .ui-seat-emblem {
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .ui-seat-emblem-empty {
    color: var(--text-muted);
    background-color: transparent;
  }

  .ui-tone-amber {
    color: var(--seat-amber);
  }
  .ui-tone-teal {
    color: var(--seat-teal);
  }
  .ui-tone-coral {
    color: var(--seat-coral);
  }
  .ui-tone-sky {
    color: var(--seat-sky);
  }
  .ui-tone-sage {
    color: var(--seat-sage);
  }
  .ui-tone-plum {
    color: var(--seat-plum);
  }

  .ui-seat-info {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
    flex: 1;
  }

  .ui-seat-name-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }

  .ui-seat-name {
    font-weight: 700;
    font-size: 0.9375rem;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .ui-seat-pill {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.1rem 0.45rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-elevated);
    color: var(--text-secondary);
  }

  .ui-seat-pill-local {
    border-color: var(--accent-primary);
    background-color: var(--accent-primary);
    color: var(--accent-primary-ink);
  }

  .ui-seat-status {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .ui-seat-status-ok {
    color: var(--status-ok-text);
  }

  .ui-seat-status-warn {
    color: var(--status-warn-text);
  }

  .ui-seat-status-danger {
    color: var(--status-danger-text);
  }

  .ui-seat-action {
    flex-shrink: 0;
  }
</style>
