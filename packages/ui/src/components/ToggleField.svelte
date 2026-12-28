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
      role="switch"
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
  .ui-toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 54px;
    cursor: pointer;
  }
  .ui-toggle-copy {
    display: flex;
    flex-direction: column;
    order: -1;
  }
  .ui-toggle-label {
    font-weight: 600;
    font-size: 18px;
  }
  .ui-toggle-hint {
    font-size: 16px;
  }
  .ui-toggle-input {
    appearance: none;
    flex: none;
    position: relative;
    width: 54px;
    height: 30px;
    margin: 0;
    border: 2px solid var(--ink);
    border-radius: 15px;
    background: #fff;
    cursor: pointer;
  }
  .ui-toggle-input::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: #fff;
  }
  .ui-toggle-input:checked {
    background: var(--ink);
  }
  .ui-toggle-input:checked::after {
    left: 27px;
  }
  .ui-toggle-input:focus-visible {
    border-radius: 15px;
  }
</style>
