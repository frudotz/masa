<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import {
    getActiveHtmlElement,
    getFocusableElements,
    getNextFocusTarget,
    scheduleFocus,
    type DomDivElement,
    type DomElement,
    type DomKeyboardEvent,
    type DomMouseEvent,
  } from '../focus-trap';

  interface Props {
    open: boolean;
    title: string;
    description?: string | undefined;
    closeLabel: string;
    testId?: string | undefined;
    onclose: () => void;
    children: Snippet;
    actions?: Snippet | undefined;
  }

  let {
    open,
    title,
    description = undefined,
    closeLabel,
    testId = undefined,
    onclose,
    children,
    actions = undefined,
  }: Props = $props();

  const uid = $props.id();
  const titleId = $derived(`${uid}-dialog-title`);
  const descId = $derived(`${uid}-dialog-desc`);

  let panelEl = $state<DomDivElement | null>(null);
  let previousActive: DomElement | null = null;
  let wasOpen = false;

  $effect(() => {
    if (open && !wasOpen) {
      wasOpen = true;
      previousActive = getActiveHtmlElement();
      void tick().then(() => {
        if (!panelEl) return;
        const focusable = getFocusableElements(panelEl);
        const first = focusable[0];
        if (first) {
          first.focus();
        } else {
          panelEl.focus();
        }
      });
    } else if (!open && wasOpen) {
      wasOpen = false;
      const target = previousActive;
      previousActive = null;
      scheduleFocus(target);
    }
  });

  function handleKeydown(event: DomKeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onclose();
      return;
    }
    if (event.key === 'Tab' && panelEl) {
      const focusable = getFocusableElements(panelEl);
      if (focusable.length === 0) {
        event.preventDefault();
        panelEl.focus();
        return;
      }
      const next = getNextFocusTarget(
        focusable,
        getActiveHtmlElement(),
        event.shiftKey,
      );
      if (next) {
        event.preventDefault();
        next.focus();
      }
    }
  }

  function handleBackdropClick(event: DomMouseEvent): void {
    if (event.target === event.currentTarget) {
      onclose();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="ui-dialog-backdrop"
    onclick={handleBackdropClick}
    data-testid={testId ? `${testId}-backdrop` : undefined}
  >
    <div
      bind:this={panelEl}
      class="ui-dialog-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      tabindex="-1"
      data-testid={testId}
    >
      <div class="ui-dialog-header">
        <h2 id={titleId} class="ui-dialog-title">{title}</h2>
        <button
          type="button"
          class="ui-dialog-close"
          aria-label={closeLabel}
          onclick={onclose}
        >
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 4 12 12M12 4 4 12"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>

      {#if description}
        <p id={descId} class="ui-dialog-desc">{description}</p>
      {/if}

      <div class="ui-dialog-body">
        {@render children()}
      </div>

      {#if actions}
        <div class="ui-dialog-actions">
          {@render actions()}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .ui-dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-dialog);
    background-color: var(--bg-backdrop);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-4);
  }

  .ui-dialog-panel {
    width: min(30rem, 100%);
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
    background-color: var(--bg-surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    padding: var(--space-5);
    box-shadow: var(--shadow-dialog);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .ui-dialog-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .ui-dialog-title {
    font-size: 1.15rem;
    line-height: 1.3;
    color: var(--text-primary);
  }

  .ui-dialog-close {
    flex-shrink: 0;
    min-width: 44px;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    cursor: pointer;
  }

  .ui-dialog-desc {
    color: var(--text-secondary);
    font-size: 0.9375rem;
  }

  .ui-dialog-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .ui-dialog-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
    padding-top: var(--space-2);
  }
</style>
