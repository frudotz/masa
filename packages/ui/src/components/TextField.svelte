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
    monospace?: boolean;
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
    monospace = false,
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
    class={['ui-input', monospace ? 'mono' : '', error ? 'ui-input-error' : '']}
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
    gap: 0.35rem;
    min-width: 0;
  }

  .ui-field-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .ui-input {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 0.55rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-input);
    color: var(--text-primary);
    line-height: 1.3;
    transition: border-color var(--motion-duration) var(--motion-ease);
  }

  .ui-input::placeholder {
    color: var(--text-muted);
  }

  .ui-input-error {
    border-color: var(--status-danger);
  }

  .ui-field-hint {
    font-size: 0.85rem;
    color: var(--text-secondary);
  }

  .ui-field-error {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--status-danger-text);
    background-color: var(--status-danger-bg);
    border: 1px solid var(--status-danger-border);
    border-radius: var(--radius-sm);
    padding: 0.35rem 0.6rem;
  }
</style>
