<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog, Notice, TextField } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import ConnectionNote from '../components/ConnectionNote.svelte';
  import Link from '../components/Link.svelte';
  import ManualExchange from '../components/ManualExchange.svelte';
  import RulesLink from '../components/RulesLink.svelte';
  import RoomTable from '../components/RoomTable.svelte';
  import TrialControls from '../components/TrialControls.svelte';
  import {
    leaveTable,
    openRoom,
    startRoomMatch,
    startSharedMatch,
  } from '../lib/connection/play';
  import { roomExtras } from '../lib/connection/room-extras';
  import { connection, toastController } from '../lib/connection/store';
  import { copyToClipboard } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  interface Props {
    roomCode: string;
    /** The visitor came with a code or a link and has not knocked yet. */
    preJoin: boolean;
    invitedGameId: string | null;
  }

  let { roomCode, preJoin, invitedGameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const snapshot = $derived($connection);
  const atDoor = $derived(preJoin && snapshot.roomCode !== roomCode);
  const invited = $derived(
    invitedGameId === null ? undefined : getGameById(invitedGameId),
  );
  const game = $derived(
    (atDoor ? invited : getGameById(snapshot.gameId)) ?? GAME_CATALOG[0]!,
  );
  const local = $derived(snapshot.seats.find((seat) => seat.isLocal) ?? null);
  const isHost = $derived(local?.role === 'host');
  const count = $derived(snapshot.seats.length);
  const bots = $derived(snapshot.seats.filter(({ role }) => role === 'bot'));
  const allReady = $derived(snapshot.seats.every(({ ready }) => ready));
  const blocked = $derived(
    ['reconnecting', 'paused'].includes(snapshot.mode) ||
      (snapshot.mode === 'manual' && snapshot.manual.step !== 'connected'),
  );
  const trust = $derived(
    game.hiddenInformation === 'trusted-dealer'
      ? t('noticeCardHostBody')
      : game.hiddenInformation === 'per-player-commit'
        ? t('noticeFleetBody')
        : null,
  );
  const startLabel = $derived(
    count < game.minPlayers
      ? t('roomNeedOne')
      : !allReady
        ? t('roomNeedReady')
        : game.maxPlayers > 2
          ? t('roomStartWith', { count })
          : t('roomStart'),
  );

  let name = $state(preferences.getSnapshot().nickname);
  let choosing = $state(false);
  let copied = $state(false);
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // A room address opened directly: the trial connection sets the room up.
  $effect(() => {
    if (!preJoin && snapshot.roomCode !== roomCode) {
      void connection.adapter.createRoom({
        gameId: game.gameId,
        playerName: preferences.getSnapshot().nickname,
      });
    }
  });

  const spacedCode = $derived(
    roomCode.length === 8
      ? `${roomCode.slice(0, 4)} ${roomCode.slice(4)}`
      : roomCode,
  );

  async function knock(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const playerName = name.trim() || $preferences.nickname;
    preferences.setNickname(playerName);
    const wanted = invited ? { gameId: invited.gameId } : {};
    const secret = router.consumeInviteSecret(roomCode);
    if (secret)
      await connection.adapter.joinByInvite({
        roomId: roomCode,
        secret,
        playerName,
        ...wanted,
      });
    else
      await connection.adapter.joinByCode({
        code: roomCode,
        playerName,
        ...wanted,
      });
    router.navigate(`/room/${roomCode}`);
  }

  function inviteUrl(): string {
    const invite = connection.adapter.getDemoInviteCredentials?.();
    return invite
      ? router.buildInviteUrl(invite.roomId, invite.secret, invite.gameId)
      : window.location.href;
  }

  async function copyLink(): Promise<void> {
    copied = await copyToClipboard(inviteUrl());
    toastController.push(
      copied ? t('roomLinkCopied') : t('roomCopyFailed'),
      copied ? 'ok' : 'warn',
    );
    if (copied) setTimeout(() => (copied = false), 1800);
  }

  async function share(): Promise<void> {
    try {
      await navigator.share({ title: 'masa', url: inviteUrl() });
    } catch {
      // Closing the share sheet is not an error.
    }
  }
</script>

<svelte:head>
  <title
    >{t('roomTitle', { code: spacedCode })} · {t(game.nameKey)} · masa</title
  >
</svelte:head>

<div class="room" data-testid="screen-room">
  <header>
    <Link to="/" class="logo" label="masa, {t('actionHome')}">masa</Link>
    <h1>
      {#if !atDoor}{t(game.nameKey)}
      {:else if invited}{t('doorTitle', { game: t(invited.nameKey) })}
      {:else}{t('doorTitleCode')}{/if}
    </h1>
    {#if !atDoor && isHost}
      <Button
        variant="quiet"
        testId="room-change-game"
        onclick={() => (choosing = true)}
      >
        {t('roomChangeGame')}
      </Button>
    {/if}
    <RulesLink {game} />
  </header>

  <div class="scene">
    <RoomTable
      gameId={game.gameId}
      maxPlayers={game.maxPlayers}
      seats={atDoor || $roomExtras.door !== 'none' ? [] : snapshot.seats}
    />
  </div>

  <div class="side">
    {#if atDoor}
      <p class="code small" data-testid="room-code">{spacedCode}</p>
      <form onsubmit={knock} data-testid="door-form">
        {#if $router.inviteFragmentCleared}
          <p data-testid="invite-cleared">{t('doorInviteSafe')}</p>
        {/if}
        <TextField
          id="door-name"
          label={t('doorNameLabel')}
          bind:value={name}
          maxlength={24}
          autocomplete="nickname"
          testId="door-name-input"
        />
        {#if trust}<p data-testid="trust-note">{trust}</p>{/if}
        <p data-testid="address-note">{t('doorAddressNote')}</p>
        <Button type="submit" variant="main" big testId="door-knock">
          {t('doorKnock')}
        </Button>
      </form>
    {:else if $roomExtras.door === 'waiting'}
      <p class="code small">{spacedCode}</p>
      <Notice testId="door-waiting">
        <p>{t('doorWaiting')}</p>
        {#snippet actions()}
          <Button onclick={leaveTable}>{t('actionCancel')}</Button>
        {/snippet}
      </Notice>
    {:else if $roomExtras.door === 'refused'}
      <Notice title={t('doorRefusedTitle')} testId="door-refused">
        <p>{t('doorRefusedBody')}</p>
        {#snippet actions()}
          <Button variant="main" onclick={() => openRoom(game.gameId)}>
            {t('navOwnTable')}
          </Button>
        {/snippet}
      </Notice>
    {:else}
      {#if snapshot.mode !== 'quota-exhausted'}
        <div class="invite">
          <p class="caption">{t('roomCodeLabel')}</p>
          <p class="code" data-testid="room-code">{spacedCode}</p>
          <div class="row">
            <Button testId="room-copy-link" onclick={copyLink}>
              {copied ? t('roomCopied') : t('roomCopyLink')}
            </Button>
            {#if canShare}
              <Button onclick={share}>{t('roomShare')}</Button>
            {/if}
          </div>
        </div>
      {/if}

      {#each $roomExtras.knocks as visitor (visitor.id)}
        <Notice
          title={t('roomKnock', { player: visitor.name })}
          testId="room-knock"
        >
          {#snippet actions()}
            <Button
              testId="knock-let-in"
              onclick={() => {
                roomExtras.answerKnock(visitor.id);
                connection.adapter.addBot();
              }}
            >
              {t('roomLetIn')}
            </Button>
            <Button
              variant="quiet"
              testId="knock-turn-away"
              onclick={() => roomExtras.answerKnock(visitor.id)}
            >
              {t('roomTurnAway')}
            </Button>
          {/snippet}
        </Notice>
      {/each}

      <div data-testid="connection-state" data-status={snapshot.mode}>
        {#if snapshot.mode === 'direct'}
          <p class="state">{t('connDirectLabel')}</p>
        {/if}
        <ConnectionNote
          {snapshot}
          onretry={() => connection.adapter.retryConnection()}
          onmanual={() => connection.adapter.createManualOffer()}
        />
      </div>
      {#if snapshot.mode === 'manual'}<ManualExchange />{/if}

      <div class="start">
        {#if trust}<p class="trust" data-testid="trust-note">{trust}</p>{/if}
        {#if isHost}
          <Button
            variant="main"
            big
            disabled={blocked || count < game.minPlayers || !allReady}
            testId="room-start"
            onclick={startRoomMatch}
          >
            {startLabel}
          </Button>
        {:else}
          <Button
            variant={local?.ready ? 'plain' : 'main'}
            big
            testId="room-ready"
            onclick={() => connection.adapter.setReady(!local?.ready)}
          >
            {local?.ready ? t('roomUnready') : t('roomReady')}
          </Button>
          {#if local?.ready}<p role="status">{t('roomWaitHost')}</p>{/if}
        {/if}
        <div class="row">
          {#if isHost && count < game.maxPlayers}
            <Button
              variant="quiet"
              testId="room-add-bot"
              onclick={() => connection.adapter.addBot()}
            >
              {t('roomAddBot')}
            </Button>
          {/if}
          {#if isHost && bots.length > 0}
            <Button
              variant="quiet"
              testId="room-remove-bot"
              onclick={() => connection.adapter.removeSeat(bots.at(-1)!.id)}
            >
              {t('roomRemoveBot')}
            </Button>
          {/if}
          {#if game.supportedModes.hotseat}
            <Button
              variant="quiet"
              testId="room-same-device"
              onclick={() =>
                startSharedMatch(game.gameId, Math.max(game.minPlayers, count))}
            >
              {t('roomSameDevice')}
            </Button>
          {/if}
          <Button variant="quiet" testId="room-leave" onclick={leaveTable}>
            {t('roomLeave')}
          </Button>
        </div>
      </div>
    {/if}
    {#if !atDoor}<TrialControls />{/if}
  </div>
</div>

<Dialog
  open={choosing}
  title={t('roomChangeGameTitle')}
  closeLabel={t('actionClose')}
  testId="change-game-dialog"
  onclose={() => (choosing = false)}
>
  <ul class="games">
    {#each GAME_CATALOG as option (option.gameId)}
      <li>
        <button
          type="button"
          aria-pressed={option.gameId === game.gameId}
          data-testid="choose-{option.gameId}"
          onclick={() => {
            connection.adapter.setGame(option.gameId);
            choosing = false;
          }}
        >
          {t(option.nameKey)}
          <span>
            {option.minPlayers === option.maxPlayers
              ? t('playersExact', { count: option.maxPlayers })
              : t('playersRange', {
                  min: option.minPlayers,
                  max: option.maxPlayers,
                })}
          </span>
        </button>
      </li>
    {/each}
  </ul>
</Dialog>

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
  .caption {
    font-size: 18px;
    font-weight: 600;
  }
  .code {
    margin: 4px 0 14px;
    font-weight: 800;
    font-stretch: 92%;
    font-size: 62px;
    line-height: 1;
    letter-spacing: 0.01em;
    white-space: nowrap;
  }
  .code.small {
    margin: 0;
    font-size: 40px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 18px;
  }
  .invite .row {
    gap: 10px;
  }
  form,
  .start {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .state {
    font-weight: 600;
  }
  .trust {
    font-size: 16px;
  }
  .games li + li {
    border-top: 1px solid var(--rule);
  }
  .games button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 54px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 700;
    font-size: 20px;
    text-align: left;
    cursor: pointer;
  }
  .games button:hover,
  .games button[aria-pressed='true'] {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 5px;
  }
  .games span {
    font-size: 16px;
    font-weight: 500;
  }

  @media (max-width: 1000px) and (orientation: landscape) {
    .room {
      grid-template-columns: minmax(0, 1fr) 312px;
      gap: 0 20px;
      padding: 14px 24px 24px;
    }
    .code {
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
    .caption {
      display: none;
    }
    .code {
      margin-bottom: 10px;
      font-size: min(54px, 14.5vw);
    }
    .start {
      margin-top: auto;
    }
  }
</style>
