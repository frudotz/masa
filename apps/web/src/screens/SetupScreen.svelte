<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Notice, TextField } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import GameChooser from '../components/GameChooser.svelte';
  import NetworkChoice from '../components/NetworkChoice.svelte';
  import RoomLayout from '../components/RoomLayout.svelte';
  import RulesLink from '../components/RulesLink.svelte';
  import type { TableSeat } from '../components/RoomTable.svelte';
  import {
    createRoom,
    enterLocalTable,
    savedMatch,
    startBots,
    startShared,
  } from '../lib/connection/play';
  import { roomErrorMessage } from '../lib/connection/status';
  import { ROOM_SERVICE } from '../lib/connection/store';
  import { clockTime } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  interface Props {
    gameId: string;
  }

  let { gameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const game = $derived(getGameById(gameId) ?? GAME_CATALOG[0]!);

  /* Nothing here speaks to the room service: a room costs free quota, so it is made only when
     the player asks for one. */
  let bots = $state(1);
  let choosing = $state(false);
  let name = $state('');
  let creating = $state(false);
  let saved = $state(false);
  let error = $state.raw<ReturnType<typeof roomErrorMessage> | null>(null);

  const seats = $derived<TableSeat[]>([
    {
      name: $preferences.nickname,
      role: 'host',
      ready: true,
      connected: true,
      isLocal: true,
    },
    ...Array.from({ length: bots }, (_, i) => ({
      name: `Masa Bot ${i + 1}`,
      role: 'bot' as const,
      ready: true,
      connected: true,
      isLocal: false,
    })),
  ]);
  const count = $derived(seats.length);
  const trust = $derived(
    game.hiddenInformation === 'trusted-dealer'
      ? t('noticeCardHostBody')
      : game.hiddenInformation === 'per-player-commit'
        ? t('noticeFleetBody')
        : null,
  );

  $effect(() => {
    const id = gameId;
    bots = 1;
    saved = false;
    error = null;
    if (getGameById(id))
      void savedMatch(id).then((found) => {
        if (id === gameId) saved = found;
      });
  });

  async function continueSaved(): Promise<void> {
    await enterLocalTable(game.gameId);
    router.navigate(`/table/${game.gameId}`);
  }

  async function invite(): Promise<void> {
    if (creating || !$preferences.hydrated) return;
    if (!$preferences.named) {
      if (!name.trim()) return;
      preferences.setNickname(name.trim());
    }
    creating = true;
    error = null;
    try {
      await createRoom(game.gameId);
    } catch (reason) {
      error = roomErrorMessage(reason);
    } finally {
      creating = false;
    }
  }
</script>

<svelte:head><title>{t(game.nameKey)} · masa</title></svelte:head>

<RoomLayout
  heading={t(game.nameKey)}
  gameId={game.gameId}
  maxPlayers={game.maxPlayers}
  {seats}
>
  {#snippet action()}
    <Button
      variant="quiet"
      testId="room-change-game"
      onclick={() => (choosing = true)}
    >
      {t('roomChangeGame')}
    </Button>
    <RulesLink {game} />
  {/snippet}

  {#if !ROOM_SERVICE}
    <p class="state" data-testid="online-off">{t('onlineOff')}</p>
  {:else}
    <div class="start">
      {#if $preferences.hydrated && !$preferences.named}
        <TextField
          id="invite-name"
          label={t('doorNameLabel')}
          bind:value={name}
          maxlength={24}
          autocomplete="nickname"
          testId="invite-name"
        />
      {/if}
      <Button
        variant="main"
        big
        disabled={creating ||
          !$preferences.hydrated ||
          (!$preferences.named && !name.trim())}
        testId="room-invite"
        onclick={invite}
      >
        {creating ? t('setupInviting') : t('setupInvite')}
      </Button>
      {#if error}
        <Notice role="alert" testId="room-error">
          <p>
            {t(error.key, {
              time: clockTime(error.resetAt, $preferences.locale),
            })}
          </p>
        </Notice>
      {/if}
      <NetworkChoice />
    </div>
  {/if}

  <div class="start">
    {#if trust}<p class="trust" data-testid="trust-note">{trust}</p>{/if}
    {#if saved}
      <Button testId="room-continue" onclick={() => continueSaved()}>
        {t('setupContinue')}
      </Button>
    {/if}
    <Button
      variant={ROOM_SERVICE ? 'plain' : 'main'}
      big
      disabled={count < game.minPlayers}
      testId="room-start"
      onclick={() => startBots(game.gameId, count)}
    >
      {count < game.minPlayers ? t('roomNeedOne') : t('setupBots')}
    </Button>
    <div class="row">
      {#if count < game.maxPlayers}
        <Button variant="quiet" testId="room-add-bot" onclick={() => bots++}>
          {t('roomAddBot')}
        </Button>
      {/if}
      {#if bots > 1}
        <Button variant="quiet" testId="room-remove-bot" onclick={() => bots--}>
          {t('roomRemoveBot')}
        </Button>
      {/if}
      {#if game.supportedModes.hotseat}
        <Button
          variant="quiet"
          testId="room-same-device"
          onclick={() =>
            startShared(game.gameId, Math.max(game.minPlayers, count))}
        >
          {t('roomSameDevice')}
        </Button>
      {/if}
    </div>
  </div>
</RoomLayout>

<GameChooser
  open={choosing}
  current={game.gameId}
  onchoose={(chosen) => {
    choosing = false;
    router.navigate(`/play/${chosen}`);
  }}
  onclose={() => (choosing = false)}
/>
