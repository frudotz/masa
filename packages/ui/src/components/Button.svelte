<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { DomMouseEvent } from '../focus-trap';

  interface Props {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md';
    type?: 'button' | 'submit' | 'reset';
    href?: string | undefined;
    disabled?: boolean;
    fullWidth?: boolean;
    ariaLabel?: string | undefined;
    ariaPressed?: boolean | undefined;
    testId?: string | undefined;
    target?: string | undefined;
    rel?: string | undefined;
    onclick?: ((event: DomMouseEvent) => void) | undefined;
    children: Snippet;
  }

  let {
    variant = 'secondary',
    size = 'md',
    type = 'button',
    href = undefined,
    disabled = false,
    fullWidth = false,
    ariaLabel = undefined,
    ariaPressed = undefined,
    testId = undefined,
    target = undefined,
    rel = undefined,
    onclick = undefined,
    children,
  }: Props = $props();

  const classes = $derived([
    'ui-btn',
    `ui-btn-${variant}`,
    `ui-btn-${size}`,
    fullWidth ? 'ui-btn-full' : '',
  ]);
</script>

{#if href !== undefined && !disabled}
  <a
    {href}
    class={classes}
    aria-label={ariaLabel}
    data-testid={testId}
    {target}
    {rel}
    {onclick}
  >
    {@render children()}
  </a>
{:else}
  <button
    {type}
    class={classes}
    {disabled}
    aria-label={ariaLabel}
    aria-pressed={ariaPressed}
    data-testid={testId}
    {onclick}
  >
    {@render children()}
  </button>
{/if}

<style>
  .ui-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    min-height: 44px;
    min-width: 44px;
    padding: 0.5rem 0.95rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    font-weight: 600;
    font-size: 0.9375rem;
    line-height: 1.2;
    text-decoration: none;
    cursor: pointer;
    max-width: 100%;
    text-align: center;
    transition:
      background-color var(--motion-duration) var(--motion-ease),
      border-color var(--motion-duration) var(--motion-ease),
      transform var(--motion-duration) var(--motion-ease);
  }

  .ui-btn-sm {
    min-height: 44px;
    padding: 0.4rem 0.75rem;
    font-size: 0.875rem;
  }

  .ui-btn-full {
    width: 100%;
  }

  .ui-btn:hover:not(:disabled) {
    border-color: var(--text-secondary);
  }

  .ui-btn:active:not(:disabled) {
    transform: translateY(1px);
  }

  .ui-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
  }

  .ui-btn-primary {
    background-color: var(--accent-primary);
    border-color: var(--accent-primary);
    color: var(--accent-primary-ink);
  }

  .ui-btn-primary:hover:not(:disabled) {
    background-color: var(--accent-primary-hover);
    border-color: var(--accent-primary-hover);
  }

  .ui-btn-secondary {
    background-color: var(--bg-elevated);
    border-color: var(--border-strong);
    color: var(--text-primary);
  }

  .ui-btn-ghost {
    background-color: transparent;
    border-color: var(--border-subtle);
    color: var(--text-primary);
  }

  .ui-btn-ghost:hover:not(:disabled) {
    background-color: var(--bg-elevated);
  }

  .ui-btn-danger {
    background-color: var(--danger);
    border-color: var(--danger);
    color: var(--danger-ink);
  }

  .ui-btn-danger:hover:not(:disabled) {
    background-color: var(--danger-hover);
    border-color: var(--danger-hover);
  }
</style>
