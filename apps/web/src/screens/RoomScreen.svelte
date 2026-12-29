<script lang="ts">
  import RoomChat from '../components/RoomChat.svelte';
  import { untrack } from 'svelte';
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Notice, TextField } from '@masa/ui/components';
  import {
    chairsFor,
    GAME_CATALOG,
    getGameById,
    hasTiles,
    peopleNeeded,
  } from '../catalog/games';
  import ConnectionNote from '../components/ConnectionNote.svelte';
  import GameChooser from '../components/GameChooser.svelte';
  import NetworkChoice from '../components/NetworkChoice.svelte';
  import RoomLayout from '../components/RoomLayout.svelte';
  import { finishedMatch } from '../games/session';
  import type { TableSeat } from '../components/RoomTable.svelte';
  import RuleChoice from '../components/RuleChoice.svelte';
  import Partners from '../components/Partners.svelte';
  import RuleNote from '../components/RuleNote.svelte';
  import RulesLink from '../components/RulesLink.svelte';
  import {
    askRoom,
    createRoom,
    inRoom,
    joinRoom,
    leaveRoom,
    noticeAction,
    resumeRoom,
  } from '../lib/connection/play';
  import {
    connectionNotice,
    doorState,
    roomErrorMessage,
    startMessage,
  } from '../lib/connection/status';
  import {
    onlineTable,
    removalConsent,
    ROOM_SERVICE,
    toastController,
  } from '../lib/connection/store';
  import { clockTime, copyToClipboard } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { hasName } from '../lib/preferences/name';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';
  import type { GameId } from '../runtime';

  interface Props {
    /** A room id, or the short code somebody typed. */
    roomCode: string;
    invitedGameId: string | null;
  }

  let { roomCode, invitedGameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
  const time = (at: number | null) => clockTime(at, $preferences.locale);

  const table = $derived($onlineTable);
  const room = $derived(table?.room ?? null);
  const mine = $derived(room?.room === roomCode);

  let name = $state(preferences.getSnapshot().nickname);
  let choosing = $state(false);
  let copied = $state(false);
  let joining = $state(false);
  let hint = $state<string | null>(null);
  /** Taken from the router once, so that a failed try can be repeated. */
  let secret = $state.raw<{ room: string; value: string } | null>(null);
  /** This browser has no seat in the room of the address. */
  let lost = $state<string | null>(null);
  let error = $state.raw<ReturnType<typeof roomErrorMessage> | null>(null);
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const invitedHere = $derived(
    secret?.room === roomCode || router.hasPendingInvite(roomCode),
  );
  const atDoor = $derived(!mine && (invitedHere || roomCode.length === 8));

  $effect(() => {
    if (invitedGameId) hint = invitedGameId;
  });

  // A reload: the same seat again.
  $effect(() => {
    const code = roomCode;
    error = null;
    if (untrack(() => mine || atDoor) || !ROOM_SERVICE) return;
    void resumeRoom(code)
      .then((found) => {
        if (!found) lost = code;
      })
      .catch((reason: unknown) => (error = roomErrorMessage(reason)));
  });

  // The match has begun.
  $effect(() => {
    if (
      mine &&
      table?.view &&
      !(table.game === 'color-cards' && room?.match?.watching) &&
      table.game &&
      (room!.matchStatus === 'playing' || room!.matchStatus === 'paused')
    )
      router.navigate(`/table/${table.game}?room=${roomCode}`);
  });

  const invited = $derived(hint === null ? undefined : getGameById(hint));
  const current = $derived(
    mine && table?.game ? getGameById(table.game) : invited,
  );
  const game = $derived(current ?? GAME_CATALOG.at(-1)!);
  const seats = $derived(
    mine
      ? room!.seats.map((seat) =>
          seat.name ? seat : { ...seat, name: t('unnamedPlayer') },
        )
      : [],
  );
  /** How many chairs the match will have, once enough people are here. */
  const size = $derived(chairsFor(game, seats.length));
  /** With the bots that will take the empty chairs, two people opposite each other. */
  const chairs = $derived.by<TableSeat[]>(() => {
    if (!game.chairs || seats.length === 0) return seats;
    const bots = Array.from(
      { length: seats.length < 2 ? 0 : size - seats.length },
      (_, i): TableSeat => ({
        name: `Masa Bot ${i + 1}`,
        role: 'bot',
        ready: true,
        connected: true,
        isLocal: false,
      }),
    );
    return seats.length === 2 && bots.length === 2
      ? [seats[0]!, bots[0]!, seats[1]!, bots[1]!]
      : [...seats, ...bots];
  });
  const local = $derived(
    mine ? (seats.find((seat) => seat.isLocal) ?? null) : null,
  );
  const host = $derived(
    mine ? (seats.find((seat) => seat.role === 'host') ?? null) : null,
  );
  const isHost = $derived(local?.role === 'host');
  const others = $derived(mine ? seats.filter((seat) => !seat.isLocal) : []);
  const count = $derived(seats.length);
  const overCapacity = $derived(count > game.maxPlayers);
  const allReady = $derived(seats.every(({ ready }) => ready));
  const allLinked = $derived(seats.every(({ connected }) => connected));
  const rules = $derived(mine ? (table?.rules ?? null) : null);
  /** What this guest has said ready to. Other rules withdraw it, and the page says so. */
  let agreed: string | null = null;
  let changed = $state(false);
  $effect(() => {
    const now = JSON.stringify([table?.game, rules]);
    if (local?.ready) {
      agreed = now;
      changed = false;
    } else {
      if (agreed !== null) changed = agreed !== now;
      agreed = null;
    }
  });
  const door = $derived(mine && table ? doorState(table) : null);
  const notice = $derived.by(() => {
    if (!mine || !table) return null;
    const note = connectionNotice(table, time, $removalConsent);
    return note?.id === 'out' ? { ...note, actions: ['leave'] as const } : note;
  });
  /* Everybody who comes in is linked within moments. Until that takes long, one line says so, as
     high as the one that follows it: the buttons below must not move under a finger. */
  const linking = $derived(notice?.id === 'connecting');
  let slow = $state(false);
  $effect(() => {
    if (!linking) return;
    const timer = setTimeout(() => (slow = true), 3000);
    return () => {
      clearTimeout(timer);
      slow = false;
    };
  });
  const finished = $derived(room?.matchStatus === 'finished');
  const trust = $derived(
    current?.hiddenInformation === 'trusted-dealer'
      ? t(
          hasTiles(current.gameId)
            ? 'noticeTileHostBody'
            : 'noticeCardHostBody',
        )
      : current?.hiddenInformation === 'per-player-commit'
        ? t('noticeFleetBody')
        : null,
  );
  const startLabel = $derived(
    count < peopleNeeded(game)
      ? t('roomNeedOne')
      : !allLinked
        ? t('roomNeedLink')
        : !allReady
          ? t('roomNeedReady')
          : count < size
            ? t('roomStartWithBots', {
                people: count,
                bots: size - count,
              })
            : game.maxPlayers > 2
              ? t('roomStartWith', { count })
              : t('roomStart'),
  );
  const canStart = $derived(
    count >= peopleNeeded(game) && !overCapacity && allReady && allLinked,
  );

  const spaced = (code: string) =>
    code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
  const code = $derived(mine ? (room!.invite?.code ?? null) : null);
  const heading = $derived(
    atDoor
      ? invited
        ? t('doorTitle', { game: t(invited.nameKey) })
        : t('doorTitleCode')
      : current
        ? t(current.nameKey)
        : t('doorTitleCode'),
  );

  async function knock(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (joining) return;
    const playerName = hasName(name) ? name.trim() : $preferences.nickname;
    if (playerName !== $preferences.nickname)
      preferences.setNickname(playerName);
    if (secret?.room !== roomCode) {
      const value = router.consumeInviteSecret(roomCode);
      secret = value === null ? null : { room: roomCode, value };
    }
    joining = true;
    error = null;
    try {
      await joinRoom(
        secret
          ? { roomId: roomCode, secret: secret.value, playerName }
          : { code: roomCode, playerName },
      );
      secret = null;
    } catch (reason) {
      error = roomErrorMessage(reason);
    } finally {
      joining = false;
    }
  }

  function inviteUrl(): string {
    return router.buildInviteUrl(
      roomCode,
      room!.invite!.secret,
      table?.game ?? undefined,
    );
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

  /* These buttons turn into their opposite, or the next one moves into their place. The second half
     of a double click must not press that. */
  const once = (event: MouseEvent, work: () => unknown): void => {
    if (event.detail < 2) work();
  };

  const start = () =>
    inRoom((runtime) => {
      const refused = runtime.startMatch();
      if (refused) toastController.push(t(startMessage(refused)), 'warn');
    });
  const rematch = () =>
    inRoom(async (runtime) => {
      const refused = await runtime.rematch();
      if (refused) toastController.push(t(startMessage(refused)), 'warn');
    });
  const changeGame = (chosen: string) =>
    inRoom(async (runtime) => {
      const refused = await runtime.changeGame(chosen as GameId);
      if (refused) toastController.push(t(startMessage(refused)), 'warn');
    });

  const changeRules = (next: Options) =>
    inRoom((runtime) => {
      const waiting = others.some(({ ready }) => ready);
      const refused = runtime.changeRules(next);
      if (refused) toastController.push(t(startMessage(refused)), 'warn');
      else if (waiting) toastController.push(t('rulesAskAgain'), 'info');
    });

  async function newRoom(): Promise<void> {
    const chosen = game.gameId;
    const kept = rules ?? undefined;
    await leaveRoom();
    if (!$preferences.named) return router.navigate(`/play/${chosen}`);
    try {
      await createRoom(chosen, kept);
    } catch (reason) {
      router.navigate(`/play/${chosen}`);
      const { key, resetAt } = roomErrorMessage(reason);
      toastController.push(t(key, { time: time(resetAt) }), 'warn');
    }
  }
</script>

<svelte:head>
  <title>{heading} · masa</title>
</svelte:head>

<RoomLayout
  {heading}
  gameId={game.gameId}
  maxPlayers={Math.max(game.maxPlayers, count)}
  seats={door ? [] : chairs}
>
  {#snippet action()}
    {#if isHost && (room?.matchStatus === 'lobby' || finished)}
      <Button
        variant="quiet"
        testId="room-change-game"
        onclick={() => (choosing = true)}
      >
        {t('roomChangeGame')}
      </Button>
    {/if}
    {#if current}<RulesLink game={current} {rules} />{/if}
  {/snippet}

  {#if !ROOM_SERVICE && !atDoor}
    <p class="state" data-testid="online-off">{t('onlineOff')}</p>
    <Button onclick={() => router.navigate('/')}>{t('actionHome')}</Button>
  {:else if atDoor}
    <p class="code small" data-testid="room-code">
      {roomCode.length === 8 ? spaced(roomCode) : ''}
    </p>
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
      {#if ROOM_SERVICE}
        <NetworkChoice />
      {:else}
        <p data-testid="online-off">{t('onlineOff')}</p>
      {/if}
      {#if error}
        <Notice role="alert" testId="room-error">
          <p>{t(error.key, { time: time(error.resetAt) })}</p>
        </Notice>
      {/if}
      <Button
        type="submit"
        variant="main"
        big
        disabled={joining || !ROOM_SERVICE}
        testId="door-knock"
      >
        {t('doorKnock')}
      </Button>
    </form>
  {:else if !mine}
    {#if lost === roomCode}
      <Notice title={t('doorLinkGoneTitle')} testId="door-lost">
        <p>{t('doorLinkGoneBody')}</p>
        {#snippet actions()}
          <Button variant="main" onclick={() => router.navigate('/')}>
            {t('actionHome')}
          </Button>
        {/snippet}
      </Notice>
    {:else if error}
      <Notice role="alert" testId="room-error">
        <p>{t(error.key, { time: time(error.resetAt) })}</p>
        {#snippet actions()}
          <Button onclick={() => router.navigate('/')}>
            {t('actionHome')}
          </Button>
        {/snippet}
      </Notice>
    {:else}
      <p class="state" role="status">{t('roomConnecting')}</p>
    {/if}
  {:else if door === 'waiting'}
    <Notice testId="door-waiting">
      <p>{t('doorWaiting')}</p>
      {#snippet actions()}
        <Button onclick={leaveRoom}>{t('actionCancel')}</Button>
      {/snippet}
    </Notice>
  {:else if door === 'unanswered'}
    <Notice title={t('doorUnansweredTitle')} testId="door-unanswered">
      <p>{t('doorUnansweredBody')}</p>
      {#snippet actions()}
        <Button
          variant="main"
          testId="door-knock-again"
          onclick={() => {
            const { code } = room!;
            void leaveRoom();
            if (code) router.navigate(`/room/${code}`);
          }}
        >
          {t('doorKnockAgain')}
        </Button>
        <Button onclick={leaveRoom}>{t('actionHome')}</Button>
      {/snippet}
    </Notice>
  {:else if door === 'refused'}
    <Notice title={t('doorRefusedTitle')} testId="door-refused">
      <p>{t('doorRefusedBody')}</p>
      {#snippet actions()}
        <Button
          variant="main"
          onclick={() =>
            leaveRoom().then(() => router.navigate('/play/checkers'))}
        >
          {t('navOwnTable')}
        </Button>
      {/snippet}
    </Notice>
  {:else if count === 0}
    {#if notice}
      <ConnectionNote {notice} onaction={noticeAction} />
    {:else}
      <p class="state" role="status">{t('roomConnecting')}</p>
    {/if}
    <Button variant="quiet" testId="room-leave" onclick={leaveRoom}>
      {t('roomLeave')}
    </Button>
  {:else}
    {#if isHost && room!.mode !== 'quota-exhausted'}
      <div class="invite">
        {#if room!.invite}
          {#if code}
            <p class="caption">{t('roomCodeLabel')}</p>
            <p class="code" data-testid="room-code">{spaced(code)}</p>
          {/if}
          <div class="row">
            <Button testId="room-copy-link" onclick={copyLink}>
              {copied ? t('roomCopied') : t('roomCopyLink')}
            </Button>
            {#if canShare}
              <Button onclick={share}>{t('roomShare')}</Button>
            {/if}
          </div>
        {:else}
          <p>{t('roomNewLinkHint')}</p>
          <div class="row">
            <Button
              testId="room-new-link"
              onclick={(event) =>
                once(event, () => askRoom((r) => r.rotateInvite()))}
            >
              {t('roomNewLink')}
            </Button>
          </div>
        {/if}
      </div>
    {:else if !isHost && host}
      <p class="state">{t('roomGuestTitle', { player: host.name })}</p>
    {/if}
    <RoomChat />
    {#if room!.locked}<p role="status">{t('roomLocked')}</p>{/if}

    {#each room!.knocks as visitor (visitor.id)}
      <Notice
        title={t('roomKnock', { player: visitor.name })}
        testId="room-knock"
      >
        {#snippet actions()}
          <Button
            testId="knock-let-in"
            onclick={(event) =>
              once(event, () => askRoom((r) => r.admit(visitor.id, true)))}
          >
            {t('roomLetIn')}
          </Button>
          <Button
            variant="quiet"
            testId="knock-turn-away"
            onclick={(event) =>
              once(event, () => askRoom((r) => r.admit(visitor.id, false)))}
          >
            {t('roomTurnAway')}
          </Button>
        {/snippet}
      </Notice>
    {/each}

    <div data-testid="connection-state" data-status={room!.mode}>
      {#if room!.mode === 'direct' && others.length > 0 && allLinked}
        <p class="state">{t('connDirectLabel')}</p>
      {/if}
      {#if linking && !slow}
        <p class="state" role="status">{t('connConnectingLabel')}</p>
      {:else if notice}
        <ConnectionNote {notice} onaction={noticeAction} />
      {/if}
    </div>

    {#if isHost && table!.suggestNewRoom}
      <Notice testId="room-suggest-new">
        <p>{t('connSuggestNewRoom')}</p>
        {#snippet actions()}
          <Button testId="room-new" onclick={newRoom}>
            {t('connNewRoom')}
          </Button>
        {/snippet}
      </Notice>
    {/if}

    {#if current?.questions && rules}
      {#if isHost && room!.matchStatus === 'lobby'}
        <RuleChoice
          questions={current.questions}
          {rules}
          onchange={changeRules}
        />
      {:else}
        <RuleNote questions={current.questions} {rules} {changed} />
      {/if}
    {:else if mine && room!.gameId && !rules}
      <p role="alert" data-testid="rules-unknown">{t('rulesUnknown')}</p>
    {/if}
    {#if current && rules}
      <Partners gameId={current.gameId} {rules} seats={chairs} />
    {/if}

    <div class="start">
      {#if trust}<p class="trust" data-testid="trust-note">{trust}</p>{/if}
      {#if (game.chairs?.length === 1 || count > 1) && count < size && room!.matchStatus === 'lobby'}
        <p class="trust" data-testid="room-bots-fill">{t('roomBotsFill')}</p>
      {/if}
      {#if overCapacity && room!.matchStatus === 'lobby'}
        <p role="status" data-testid="room-over-capacity">
          {t('roomOverCapacity', { count: game.maxPlayers })}
        </p>
      {/if}
      {#if notice?.id === 'out'}
        <p>{t('roomWaitNext')}</p>
      {:else if finished}
        <p role="status">{t('roomMatchOver')}</p>
        {#if isHost}
          <Button variant="main" big testId="room-rematch" onclick={rematch}>
            {t('endAgain')}
          </Button>
        {:else}
          <p>{t('roomWaitNext')}</p>
        {/if}
        {#if $finishedMatch?.room === roomCode}
          <Button onclick={() => router.navigate('/result')}>
            {t('roomSeeResult')}
          </Button>
        {/if}
      {:else if room!.matchStatus !== 'lobby'}
        <Button
          variant="main"
          big
          testId="room-to-table"
          onclick={() =>
            table!.game &&
            router.navigate(`/table/${table!.game}?room=${roomCode}`)}
        >
          {t('roomBackToTable')}
        </Button>
      {:else if isHost}
        <Button
          variant="main"
          big
          disabled={!canStart || room!.starting}
          testId="room-start"
          onclick={start}
        >
          {room!.starting ? t('roomStarting') : startLabel}
        </Button>
      {:else}
        <Button
          variant={local?.ready ? 'plain' : 'main'}
          big
          disabled={!table!.game || !rules}
          testId="room-ready"
          onclick={(event) =>
            once(event, () => inRoom((r) => r.setReady(!local?.ready)))}
        >
          {local?.ready ? t('roomUnready') : t('roomReady')}
        </Button>
        {#if local?.ready}
          <p role="status">{t('roomWaitHost')}</p>
        {:else if room!.visiting}
          <p role="status">{t('roomWaitNext')}</p>
        {:else if !table!.game}
          <p role="status">{t('roomGuestNoTable')}</p>
        {/if}
      {/if}
      <div class="row">
        {#if isHost}
          <Button
            variant="quiet"
            testId="room-lock"
            ariaPressed={room!.locked}
            onclick={(event) =>
              once(event, () => askRoom((r) => r.lock(!room!.locked)))}
          >
            {room!.locked ? t('roomUnlock') : t('roomLock')}
          </Button>
          {#each others.filter((seat) => !seat.connected || (overCapacity && room!.matchStatus === 'lobby')) as seat (seat.id)}
            <Button
              variant="quiet"
              testId="room-remove-player"
              onclick={(event) =>
                once(event, () => askRoom((r) => r.removeSeat(seat.seat)))}
            >
              {t('roomRemovePlayer', { player: seat.name })}
            </Button>
          {/each}
        {/if}
        <Button variant="quiet" testId="room-leave" onclick={leaveRoom}>
          {t('roomLeave')}
        </Button>
      </div>
    </div>
  {/if}
</RoomLayout>

<GameChooser
  open={choosing}
  current={game.gameId}
  onchoose={(chosen) => {
    choosing = false;
    void changeGame(chosen);
  }}
  onclose={() => (choosing = false)}
/>
