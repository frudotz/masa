<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import Link from './Link.svelte';
  import RoomTable, { type TableSeat } from './RoomTable.svelte';

  interface Props {
    heading: string;
    gameId: string;
    maxPlayers: number;
    seats: readonly TableSeat[];
    action?: Snippet | undefined;
    children: Snippet;
  }

  let {
    heading,
    gameId,
    maxPlayers,
    seats,
    action = undefined,
    children,
  }: Props = $props();

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
</script>

<!-- One step back from the table: the chairs and who has come, and beside it what to do. -->
<div class="room" data-testid="screen-room">
  <header>
    <Link to="/" class="logo" label="masa, {t('actionHome')}">masa</Link>
    <h1>{heading}</h1>
    {@render action?.()}
  </header>

  <div class="scene">
    <RoomTable {gameId} {maxPlayers} {seats} />
  </div>

  <div class="side">{@render children()}</div>
</div>

<style>
  .room {
    display: grid;
    grid-template-rows: auto 1fr;
    grid-template-columns: minmax(0, 1fr) 372px;
    gap: 0 36px;
    min-height: 100dvh;
    padding: 18px 40px 28px;
    overflow-x: clip;
  }
  header {
    display: flex;
    grid-column: 1 / 3;
    align-items: center;
    gap: 28px;
  }
  h1 {
    font-size: 32px;
  }
  .scene {
    align-self: center;
    justify-self: center;
    width: min(100%, (100dvh - 100px) * 1.125);
  }
  .side {
    display: flex;
    flex-direction: column;
    align-self: center;
    gap: 22px;
  }
  .side :global(.caption) {
    font-size: 18px;
    font-weight: 600;
  }
  .side :global(.code) {
    margin: 4px 0 14px;
    font-weight: 800;
    font-stretch: 92%;
    font-size: 62px;
    line-height: 1;
    letter-spacing: 0.01em;
    white-space: nowrap;
  }
  .side :global(.code.small) {
    margin: 0;
    font-size: 40px;
  }
  .side :global(.row) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 18px;
  }
  .side :global(.invite .row) {
    gap: 10px;
  }
  .side :global(form),
  .side :global(.start) {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .side :global(.state) {
    font-weight: 600;
  }
  .side :global(.trust) {
    font-size: 16px;
  }

  @media (max-width: 1000px) and (orientation: landscape) {
    .room {
      grid-template-columns: minmax(0, 1fr) 312px;
      gap: 0 20px;
      padding: 14px 24px 24px;
    }
    .side :global(.code) {
      font-size: 52px;
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .scene {
      align-self: start;
    }
  }
  @media (max-width: 760px), (orientation: portrait) {
    .room {
      display: flex;
      flex-direction: column;
      padding: 10px 18px 18px;
    }
    header {
      gap: 14px;
    }
    header :global(.logo) {
      font-size: 30px;
    }
    h1 {
      margin-right: auto;
      font-size: 24px;
    }
    .scene {
      width: min(100% + 72px, 62dvh);
      margin: 2px -36px 0;
    }
    .side {
      flex: 1;
      align-self: center;
      width: min(100%, 560px);
      gap: 14px;
    }
    .side :global(.caption) {
      display: none;
    }
    .side :global(.code) {
      margin-bottom: 10px;
      font-size: min(54px, 14.5vw);
    }
    .side :global(.start) {
      margin-top: auto;
    }
  }
</style>
