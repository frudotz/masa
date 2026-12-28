<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { DomMouseEvent } from '../focus-trap';

  interface Props {
    /** `main` is the one thing to press now: at most one on a screen. `quiet` is a text link. */
    variant?: 'main' | 'plain' | 'quiet';
    type?: 'button' | 'submit';
    href?: string | undefined;
    disabled?: boolean;
    big?: boolean;
    ariaPressed?: boolean | undefined;
    testId?: string | undefined;
    onclick?: ((event: DomMouseEvent) => void) | undefined;
    children: Snippet;
  }

  let {
    variant = 'plain',
    type = 'button',
    href = undefined,
    disabled = false,
    big = false,
    ariaPressed = undefined,
    testId = undefined,
    onclick = undefined,
    children,
  }: Props = $props();
</script>

{#if href !== undefined}
  <a
    {href}
    class={['ui-button', variant, { big }]}
    data-testid={testId}
    {onclick}
  >
    {@render children()}
  </a>
{:else}
  <button
    {type}
    {disabled}
    class={['ui-button', variant, { big }]}
    aria-pressed={ariaPressed}
    data-testid={testId}
    {onclick}
  >
    {@render children()}
  </button>
{/if}

<style>
  .ui-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 48px;
    padding: 0 20px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    font-weight: 700;
    font-stretch: 92%;
    font-size: 18px;
    line-height: 1.15;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
  }
  .ui-button:hover {
    background: #dfeae6;
  }
  .ui-button:active {
    transform: translateY(2px);
  }
  .main {
    background: var(--red);
    border-color: var(--red);
    color: #fff;
  }
  .main:hover {
    background: var(--red-dark);
    border-color: var(--red-dark);
  }
  .ui-button:disabled {
    background: none;
    border: 2px dashed currentColor;
    color: var(--text);
    cursor: default;
    transform: none;
  }
  .quiet,
  .quiet:hover {
    min-height: 44px;
    min-width: 44px;
    padding: 0 4px;
    border: 0;
    background: none;
    color: inherit;
    font-weight: 600;
    font-stretch: 100%;
    font-size: 17px;
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  .big {
    min-height: 60px;
    font-size: 23px;
  }
</style>
