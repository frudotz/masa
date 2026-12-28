<script lang="ts">
  import { STATUS_TONE_MAP, type ConnectionStatusKind } from '../tokens';

  interface Props {
    status: ConnectionStatusKind;
    label: string;
    detail?: string | undefined;
    demoTag?: string | undefined;
    testId?: string | undefined;
  }

  let {
    status,
    label,
    detail = undefined,
    demoTag = undefined,
    testId = undefined,
  }: Props = $props();

  const tone = $derived(STATUS_TONE_MAP[status]);
</script>

<div
  class={['ui-status', `ui-status-${tone}`]}
  role="status"
  data-status={status}
  data-testid={testId}
>
  <span class="ui-status-head">
    <span class="ui-status-icon" aria-hidden="true">
      {#if status === 'direct'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <circle cx="8" cy="8" r="5.5" fill="currentColor" />
        </svg>
      {:else if status === 'relay'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <circle cx="3.5" cy="8" r="2.2" fill="currentColor" />
          <circle cx="12.5" cy="8" r="2.2" fill="currentColor" />
          <path
            d="M5.7 8H10.3"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-dasharray="2 1.5"
          />
        </svg>
      {:else if status === 'manual'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <rect
            x="2.2"
            y="2.2"
            width="4.5"
            height="4.5"
            stroke="currentColor"
            stroke-width="1.5"
          />
          <rect
            x="9.3"
            y="9.3"
            width="4.5"
            height="4.5"
            stroke="currentColor"
            stroke-width="1.5"
          />
          <path
            d="M9.5 4.5H13.5M2.5 11.5H6.5"
            stroke="currentColor"
            stroke-width="1.6"
          />
        </svg>
      {:else if status === 'local'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <polygon points="8,2 14,8 8,14 2,8" fill="currentColor" />
        </svg>
      {:else if status === 'reconnecting'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <path
            d="M13 8a5 5 0 1 1-1.5-3.6"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
          <path
            d="M11.5 2.5v2.8h-2.8"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      {:else if status === 'paused'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <rect x="4" y="3" width="3" height="10" rx="1" fill="currentColor" />
          <rect x="9" y="3" width="3" height="10" rx="1" fill="currentColor" />
        </svg>
      {:else if status === 'relay-disabled'}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <path
            d="M8 2 14 13H2L8 2Z"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
        </svg>
      {:else}
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <rect
            x="2.5"
            y="2.5"
            width="11"
            height="11"
            rx="2"
            stroke="currentColor"
            stroke-width="1.6"
          />
          <path
            d="M5.5 5.5 10.5 10.5M10.5 5.5 5.5 10.5"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      {/if}
    </span>
    <span class="ui-status-label">{label}</span>
    {#if demoTag}
      <span class="ui-status-demo-tag">{demoTag}</span>
    {/if}
  </span>
  {#if detail}
    <p class="ui-status-detail">{detail}</p>
  {/if}
</div>

<style>
  .ui-status {
    display: inline-flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.45rem 0.75rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--status-info-border);
    background-color: var(--status-info-bg);
    color: var(--status-info-text);
    max-width: 100%;
  }

  .ui-status-ok {
    border-color: var(--status-ok-border);
    background-color: var(--status-ok-bg);
    color: var(--status-ok-text);
  }

  .ui-status-warn {
    border-color: var(--status-warn-border);
    background-color: var(--status-warn-bg);
    color: var(--status-warn-text);
  }

  .ui-status-danger {
    border-color: var(--status-danger-border);
    background-color: var(--status-danger-bg);
    color: var(--status-danger-text);
  }

  .ui-status-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }

  .ui-status-icon {
    display: inline-flex;
    flex-shrink: 0;
  }

  .ui-status-label {
    font-weight: 700;
    font-size: 0.875rem;
  }

  .ui-status-demo-tag {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.08rem 0.4rem;
    border-radius: var(--radius-pill);
    border: 1px solid currentColor;
  }

  .ui-status-detail {
    font-size: 0.84rem;
    line-height: 1.4;
  }
</style>
