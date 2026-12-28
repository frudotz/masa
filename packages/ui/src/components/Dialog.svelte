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
    /** For something to read instead of a question. */
    wide?: boolean;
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
    wide = false,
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
      class={['ui-dialog-panel', { wide }]}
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
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 16px;
    overflow: auto;
    background: rgb(16 24 22 / 0.55);
  }
  .ui-dialog-panel {
    --text: var(--ink);
    --focus: var(--ink);
    --focus-halo: #fff;
    width: min(420px, 100%);
    padding: 20px 22px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    background: var(--paper);
    color: var(--ink);
  }
  .wide {
    width: min(660px, 100%);
  }
  .ui-dialog-panel:focus-visible {
    border-radius: 12px;
  }
  .ui-dialog-header {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }
  .ui-dialog-title {
    padding-top: 8px;
    font-size: 27px;
  }
  .ui-dialog-close {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-right: -10px;
    border: 0;
    border-radius: 8px;
    background: none;
    cursor: pointer;
  }
  .ui-dialog-close:hover {
    background: #dfeae6;
  }
  .ui-dialog-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 20px;
  }
</style>
