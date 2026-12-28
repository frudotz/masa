<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props {
    id: string;
    label: string;
    checked: boolean;
    hint?: string | undefined;
    disabled?: boolean;
    testId?: string | undefined;
    onchange?: ((checked: boolean) => void) | undefined;
  }

  let {
    id,
    label,
    checked = $bindable(),
    hint = undefined,
    disabled = false,
    testId = undefined,
    onchange = undefined,
  }: Props = $props();

  const hintId = $derived(`${id}-hint`);

  const handleChange: NonNullable<HTMLInputAttributes['onchange']> = (
    event,
  ) => {
    checked = event.currentTarget.checked;
    onchange?.(event.currentTarget.checked);
  };
</script>

<div class="ui-toggle-wrap">
  <label class="ui-toggle-row" for={id}>
    <input
      {id}
      type="checkbox"
      {checked}
      {disabled}
      data-testid={testId}
      aria-describedby={hint ? hintId : undefined}
      class="ui-toggle-input"
      onchange={handleChange}
    />
    <span class="ui-toggle-copy">
      <span class="ui-toggle-label">{label}</span>
      {#if hint}
        <span id={hintId} class="ui-toggle-hint">{hint}</span>
      {/if}
    </span>
  </label>
</div>

<style>
  .ui-toggle-wrap {
    min-width: 0;
  }

  .ui-toggle-row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0.65rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-subtle);
    cursor: pointer;
  }

  .ui-toggle-input {
    width: 1.25rem;
    height: 1.25rem;
    margin-top: 0.15rem;
    flex-shrink: 0;
    accent-color: var(--accent-primary);
    cursor: pointer;
  }

  .ui-toggle-copy {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .ui-toggle-label {
    font-weight: 600;
    font-size: 0.9375rem;
    color: var(--text-primary);
  }

  .ui-toggle-hint {
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
</style>
