<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Notice, TextField } from '@masa/ui/components';
  import {
    chairsFor,
    GAME_CATALOG,
    getGameById,
    hasTiles,
  } from '../catalog/games';
  import { defaultRules } from '../catalog/questions';
  import GameChooser from '../components/GameChooser.svelte';
  import NetworkChoice from '../components/NetworkChoice.svelte';
  import RoomLayout from '../components/RoomLayout.svelte';
  import Partners from '../components/Partners.svelte';
  import RuleChoice from '../components/RuleChoice.svelte';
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
  import { hasName } from '../lib/preferences/name';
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
  let added = $state(1);
  /** On this device, in a game where bots take the empty chairs. */
  let people = $state(1);
  /** The size of the table, in a game that knows more than one. */
  let wanted = $state(0);
  /** The house rules that differ from the usual ones of the game. */
  let chosen = $state.raw<Options>({});
  let choosing = $state(false);
  let name = $state('');
  let creating = $state(false);
  let saved = $state(false);
  let error = $state.raw<ReturnType<typeof roomErrorMessage> | null>(null);

  const rules = $derived({ ...defaultRules(game.questions), ...chosen });
  const chairs = $derived(chairsFor(game, Math.max(people, wanted)));
  const otherSize = $derived(
    game.chairs?.find((size) => size !== chairs && size >= people),
  );
  const bots = $derived(game.chairs ? chairs - people : added);
  const seats = $derived.by(() => {
    const seat = (name: string, role: TableSeat['role']): TableSeat => ({
      name,
      role,
      ready: true,
      connected: true,
      isLocal: role === 'host',
    });
    const near = [
      seat($preferences.nickname, 'host'),
      ...Array.from({ length: people - 1 }, (_, i) =>
        seat(t('roomSecondPlayer', { number: i + 2 }), 'guest'),
      ),
    ];
    const others = Array.from({ length: bots }, (_, i) =>
      seat(`Masa Bot ${i + 1}`, 'bot'),
    );
    // Two people sit opposite each other.
    if (people === 2 && bots === 2) near.splice(1, 0, others.shift()!);
    return [...near, ...others];
  });
  const count = $derived(seats.length);
  const trust = $derived(
    game.hiddenInformation === 'trusted-dealer'
      ? t(hasTiles(gameId) ? 'noticeTileHostBody' : 'noticeCardHostBody')
      : game.hiddenInformation === 'per-player-commit'
        ? t('noticeFleetBody')
        : null,
  );

  $effect(() => {
    const id = gameId;
    added = 1;
    people = 1;
    wanted = 0;
    chosen = {};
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
      if (!hasName(name)) return;
      preferences.setNickname(name.trim());
    }
    creating = true;
    error = null;
    try {
      await createRoom(game.gameId, rules);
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
  maxPlayers={game.chairs ? chairs : game.maxPlayers}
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
    <RulesLink {game} {rules} />
  {/snippet}

  {#if game.questions}
    <RuleChoice
      questions={game.questions}
      {rules}
      onchange={(next) => (chosen = next)}
    />
  {/if}
  <Partners gameId={game.gameId} {rules} {seats} />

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
          (!$preferences.named && !hasName(name))}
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
      onclick={() =>
        people > 1
          ? startShared(game.gameId, people, bots, rules)
          : startBots(game.gameId, count, rules)}
    >
      {count < game.minPlayers
        ? t('roomNeedOne')
        : people > 1
          ? t('setupPeople', { count: people })
          : t('setupBots')}
    </Button>
    <div class="row">
      {#if game.chairs}
        {#if otherSize}
          <Button
            variant="quiet"
            testId="room-table-size"
            onclick={() => (wanted = otherSize)}
          >
            {t(otherSize === 4 ? 'setupFourChairs' : 'setupTwoChairs')}
          </Button>
        {/if}
        {#if people < game.maxPlayers}
          <Button
            variant="quiet"
            testId="room-add-person"
            onclick={() => people++}
          >
            {t('setupAddPerson')}
          </Button>
        {/if}
        {#if people > 1}
          <Button
            variant="quiet"
            testId="room-remove-person"
            onclick={() => people--}
          >
            {t('setupRemovePerson')}
          </Button>
        {/if}
      {/if}
      {#if !game.chairs && count < game.maxPlayers}
        <Button variant="quiet" testId="room-add-bot" onclick={() => added++}>
          {t('roomAddBot')}
        </Button>
      {/if}
      {#if !game.chairs && added > 1}
        <Button
          variant="quiet"
          testId="room-remove-bot"
          onclick={() => added--}
        >
          {t('roomRemoveBot')}
        </Button>
      {/if}
      {#if game.supportedModes.hotseat && !game.chairs}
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
