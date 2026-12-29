<script lang="ts">
  import { tick } from 'svelte';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { onlineTable } from '../lib/connection/store';
  import { chat } from '../lib/connection/chat';
  import { inRoom } from '../lib/connection/play';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  let { playing = false }: { playing?: boolean } = $props();
  const { lines, muted, unread } = chat;
  const t = (key: MessageKey) => tLocale($preferences.locale, key);
  const room = $derived($onlineTable?.room);
  const others = $derived(room?.seats.filter((s) => !s.isLocal) ?? []);
  const quiet = $derived(playing && $onlineTable?.seat === $onlineTable?.turn);

  let open = $state(false);
  let draft = $state('');
  let failed = $state(false);
  let log = $state<HTMLOListElement>();
  let input = $state<HTMLInputElement>();
  let toggle = $state<HTMLButtonElement>();

  $effect(() => {
    if (open && log) {
      if ($lines.length) $unread = false;
      log.scrollTop = log.scrollHeight;
    }
  });

  async function change() {
    open = !open;
    await tick();
    if (open) input?.focus();
    else toggle?.focus();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    void inRoom((runtime) => {
      failed = !runtime.say(draft);
      if (!failed) draft = '';
      input?.focus();
    });
  }
</script>

{#if $preferences.chatEnabled && !room?.match?.watching && room?.seats.some((s) => s.isLocal)}
  <div class={['chat', { playing, open }]}>
    <button
      class="toggle"
      type="button"
      bind:this={toggle}
      aria-expanded={open}
      data-testid="chat-toggle"
      onclick={change}
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        {#if open}
          <path d="M5 5l14 14M19 5 5 19" />
        {:else}
          <path
            d="M6 3h12q4 0 4 4v7q0 4-4 4h-7l-6 4v-4q-3 0-3-4V7q0-4 4-4Z M7 9h10M7 13h6"
          />
        {/if}
      </svg>
      <span class={{ 'sr-only': playing && !open }}>
        {open ? t('chatClose') : t('chatTitle')}
      </span>
      {#if !open && $unread}
        <span class="dot" data-testid="chat-unread">
          <span class="sr-only">{t('chatUnread')}</span>
        </span>
      {/if}
    </button>
    {#if open}
      <div class="panel" data-testid="chat-panel">
        {#if others.length}
          <div class="people">
            {#each others as other (other.seat)}
              {const off = $derived($muted.includes(other.seat))}
              <button
                type="button"
                data-testid="chat-mute"
                onclick={() =>
                  ($muted = off
                    ? $muted.filter((id) => id !== other.seat)
                    : [...$muted, other.seat])}
              >
                <bdi>{other.name}</bdi> · {off
                  ? t('chatUnmute')
                  : t('chatMute')}
              </button>
            {/each}
          </div>
        {/if}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users scroll the message list.) -->
        <ol
          bind:this={log}
          tabindex="0"
          aria-label={t('chatTitle')}
          aria-live={quiet ? 'off' : 'polite'}
          aria-relevant="additions"
          data-testid="chat-log"
        >
          {#each $lines as line (line)}
            <li>
              <strong><bdi>{line.name}</bdi></strong> <bdi>{line.text}</bdi>
            </li>
          {:else}
            <li>{t('chatEmpty')}</li>
          {/each}
        </ol>
        <form onsubmit={submit}>
          <input
            bind:this={input}
            bind:value={draft}
            autocomplete="off"
            maxlength="400"
            aria-label={t('chatText')}
            placeholder={t('chatText')}
            data-testid="chat-input"
            onkeydown={(event) => {
              if (event.key === 'Escape' && !event.isComposing) void change();
            }}
          />
          <Button
            type="submit"
            testId="chat-send"
            disabled={!draft.trim() || [...draft].length > 200}
          >
            {t('chatSend')}
          </Button>
        </form>
        {#if failed}<p role="status">{t('chatFailed')}</p>{/if}
        {#if room.mode === 'relay'}<p>{t('chatRelay')}</p>{/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .chat {
    --text: var(--ink);
    --focus: var(--ink);
    --focus-halo: var(--paper);
    color: var(--ink);
    text-align: left;
    min-width: 0;
    font:
      500 17px/1.4 Asap,
      sans-serif;
  }
  .playing:not(.open) {
    position: absolute;
    z-index: 5;
    top: 66px;
    left: 10px;
  }
  :global(
      :root:is(
        [data-surface^='okey'],
        [data-surface='pisti'],
        [data-surface='batak']
      )
    )
    .playing:not(.open) {
    top: 8px;
    left: 62px;
  }
  /* On a low screen a corner of the Okey table lies there. */
  @media (max-height: 480px) and (orientation: landscape) {
    :global(:root[data-surface='okey']) .playing:not(.open) {
      left: 150px;
    }
  }
  @media (orientation: portrait) {
    .playing:not(.open) {
      top: 8px;
      left: 62px;
    }
  }
  .open {
    background: var(--paper);
    border-radius: 12px;
    box-shadow: 0 3px 0 rgb(0 0 0 / 16%);
    padding: 0 14px 14px;
  }
  .playing.open {
    width: min(100%, 560px);
    margin: 0 auto;
  }
  button {
    cursor: pointer;
    border: 0;
    background: transparent;
    font-weight: 700;
    min-height: 44px;
  }
  .toggle {
    display: flex;
    gap: 10px;
    align-items: center;
    position: relative;
    padding: 0 4px;
  }
  .playing:not(.open) .toggle {
    justify-content: center;
    width: 44px;
    border-radius: 50%;
    background: var(--paper);
    box-shadow: 0 2px 4px rgb(0 0 0 / 22%);
  }
  .dot {
    width: 14px;
    height: 14px;
    background: var(--red);
    border-radius: 50%;
    box-shadow: 0 0 0 2px var(--paper);
  }
  .playing .dot {
    position: absolute;
    right: 0;
    top: 0;
  }
  /* Square boards leave half the excess width on either side. The other
     tables use that space for hands and fleets, so stay in normal flow. */
  @media (min-width: calc(100vh + 460px)) and (min-height: 560px) {
    :global(
        html:is(
          [data-surface='checkers'],
          [data-surface='chess'],
          [data-surface='race-board']
        )
      )
      .playing.open {
      position: absolute;
      top: 72px;
      left: 10px;
      z-index: 5;
      width: min(360px, 50vw - 50dvh);
      max-height: calc(100dvh - 88px);
      overflow: auto;
    }
  }
  .people {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    border-top: 1px solid var(--rule);
  }
  .people button {
    font-size: 15px;
    text-decoration: underline;
    text-underline-offset: 3px;
    overflow-wrap: anywhere;
    padding: 0;
  }
  ol {
    background: var(--floor);
    border-radius: 6px;
    padding: 10px 12px;
    max-height: min(28dvh, 230px);
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
  }
  li + li {
    margin-top: 8px;
  }
  strong {
    margin-right: 5px;
  }
  .panel form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    margin-top: 12px;
  }
  @media (min-width: calc(100vh + 460px)) and (min-height: 560px) {
    .playing .panel form {
      grid-template-columns: 1fr;
    }
  }
  input {
    min-width: 0;
    width: 100%;
    padding: 6px 10px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--paper);
  }
  p {
    font-size: 15px;
    margin-top: 8px;
  }
</style>
