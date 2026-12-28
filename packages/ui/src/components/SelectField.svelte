<script lang="ts">
  import type { HTMLSelectAttributes } from 'svelte/elements';

  export interface SelectOption {
    readonly value: string;
    readonly label: string;
  }

  interface Props {
    id: string;
    label: string;
    value: string;
    options: readonly SelectOption[];
    hint?: string | undefined;
    disabled?: boolean;
    testId?: string | undefined;
    onchange?: ((value: string) => void) | undefined;
  }

  let {
    id,
    label,
    value = $bindable(),
    options,
    hint = undefined,
    disabled = false,
    testId = undefined,
    onchange = undefined,
  }: Props = $props();

  const hintId = $derived(`${id}-hint`);

  const handleChange: NonNullable<HTMLSelectAttributes['onchange']> = (
    event,
  ) => {
    value = event.currentTarget.value;
    onchange?.(event.currentTarget.value);
  };
</script>

<div class="ui-field">
  <label class="ui-field-label" for={id}>{label}</label>
  <select
    {id}
    {value}
    {disabled}
    data-testid={testId}
    aria-describedby={hint ? hintId : undefined}
    class="ui-select"
    onchange={handleChange}
  >
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
  {#if hint}
    <p id={hintId} class="ui-field-hint">{hint}</p>
  {/if}
</div>

<style>
  .ui-field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .ui-field-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .ui-select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 0.55rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-input);
    color: var(--text-primary);
    cursor: pointer;
  }

  .ui-field-hint {
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
</style>
