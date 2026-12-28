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
    gap: 6px;
  }
  .ui-field-label {
    font-weight: 700;
  }
  .ui-field-hint {
    font-size: 16px;
  }
  .ui-select {
    height: 48px;
    width: 100%;
    padding: 0 14px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    font-weight: 700;
    font-size: 19px;
  }
</style>
