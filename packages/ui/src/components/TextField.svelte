<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props {
    id: string;
    label: string;
    value: string;
    placeholder?: string | undefined;
    hint?: string | undefined;
    error?: string | undefined;
    type?: 'text' | 'search';
    autocomplete?: HTMLInputAttributes['autocomplete'] | undefined;
    maxlength?: number | undefined;
    readonly?: boolean;
    disabled?: boolean;
    testId?: string | undefined;
    oninput?: ((value: string) => void) | undefined;
  }

  let {
    id,
    label,
    value = $bindable(),
    placeholder = undefined,
    hint = undefined,
    error = undefined,
    type = 'text',
    autocomplete = undefined,
    maxlength = undefined,
    readonly = false,
    disabled = false,
    testId = undefined,
    oninput = undefined,
  }: Props = $props();

  const hintId = $derived(`${id}-hint`);
  const errorId = $derived(`${id}-error`);
  const describedBy = $derived(
    [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') ||
      undefined,
  );

  const handleInput: NonNullable<HTMLInputAttributes['oninput']> = (event) => {
    value = event.currentTarget.value;
    oninput?.(event.currentTarget.value);
  };
</script>

<div class="ui-field">
  <label class="ui-field-label" for={id}>{label}</label>
  <input
    {id}
    {type}
    {value}
    {placeholder}
    {autocomplete}
    {maxlength}
    {readonly}
    {disabled}
    data-testid={testId}
    aria-describedby={describedBy}
    aria-invalid={error ? 'true' : undefined}
    class="ui-input"
    oninput={handleInput}
  />
  {#if hint}
    <p id={hintId} class="ui-field-hint">{hint}</p>
  {/if}
  {#if error}
    <p id={errorId} class="ui-field-error" role="alert">{error}</p>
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
  .ui-input {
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
  .ui-input::placeholder {
    color: #5b6966;
    font-weight: 500;
    opacity: 1;
  }
  .ui-field-error {
    font-weight: 700;
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-decoration-color: var(--red);
    text-underline-offset: 4px;
  }
</style>
