<script lang="ts">
  import RoomChat from '../components/RoomChat.svelte';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { getGameById } from '../catalog/games';
  import GameChooser from '../components/GameChooser.svelte';
  import Tally from '../components/Tally.svelte';
  import { finishedMatch } from '../games/session';
  import type { GameUi } from '../games/types';
  import {
    inRoom,
    leaveLocal,
    leaveRoom,
    replayLocal,
  } from '../lib/connection/play';
  import { startMessage } from '../lib/connection/status';
  import { onlineTable, toastController } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';
  import type { GameId, Runtime } from '../runtime';

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const match = $derived($finishedMatch);
  let ui = $state.raw<GameUi | null>(null);
  let choosing = $state(false);

  /* The room of this match, while this page still sits in it. */
  const table = $derived(
    match?.room && $onlineTable?.room?.room === match.room
      ? $onlineTable
      : null,
  );
  const online = $derived(!!match && match.room !== null);
  const isHost = $derived(
    !!table?.room?.seats.some((seat) => seat.isLocal && seat.role === 'host'),
  );
  const newTable = $derived(
    table?.room?.matchStatus === 'lobby' && !table.room.match && !!table.game,
  );

  // The next match of the room has begun.
  $effect(() => {
    const room = table?.room;
    if (
      table?.view &&
      table.game &&
      room?.match &&
      room.match.start !== match!.key &&
      room.matchStatus === 'playing'
    )
      router.navigate(`/table/${table.game}?room=${room.room}`);
  });

  $effect(() => {
    const load = match && getGameById(match.gameId)?.loadUi;
    if (load) void load().then((loaded) => (ui = loaded));
  });

  const list = (names: readonly string[]) =>
    new Intl.ListFormat($preferences.locale).format(names);
  const title = $derived.by(() => {
    if (!match) return t('endEmptyTitle');
    const { outcome, names, seat, shared } = match;
    if (outcome.title) return t(outcome.title);
    if (outcome.draw) return t('endDraw');
    const winners = outcome.winners.map((winner) => names[winner]!);
    if (winners.length === 0) return t('endNoResult');
    if (winners.length > 1 && !shared && outcome.winners.includes(seat ?? -1))
      return t('endTeamYou');
    if (winners.length > 1) return t('endShared', { players: list(winners) });
    return !shared && outcome.winners[0] === seat
      ? t('endWonYou')
      : t('endWon', { player: winners[0]! });
  });
  const reason = $derived.by(() => {
    const outcome = match?.outcome;
    if (!match || !outcome?.reason) return null;
    const winner = outcome.winners[0] ?? 0;
    return t(outcome.reason, {
      player: match.names[winner]!,
      other: match.names[winner === 0 ? 1 : 0]!,
      // Who won with them, where two did.
      partner: match.names[outcome.winners[1] ?? winner]!,
      about: match.names[outcome.about ?? 0]!,
      ...outcome.values,
    });
  });
  const tally = $derived(
    match?.wins.some((wins) => wins > 0)
      ? match.names
          .map((name, seat) => ({ name, wins: match.wins[seat] ?? 0 }))
          .sort((a, b) => b.wins - a.wins)
      : [],
  );

  const toRoom = () => router.navigate(`/room/${match!.room}`);

  async function onRoom(
    work: (runtime: Runtime) => ReturnType<Runtime['rematch']>,
  ): Promise<void> {
    await inRoom(async (runtime) => {
      const refused = await work(runtime);
      if (refused) toastController.push(t(startMessage(refused)), 'warn');
    });
    toRoom();
  }

  function again(): void {
    if (!online) void replayLocal();
    else if (isHost && !newTable) void onRoom((runtime) => runtime.rematch());
    else toRoom();
  }

  function otherGame(): void {
    if (online) choosing = true;
    else router.navigate(`/play/${match!.gameId}`);
  }

  const leave = () => (online ? leaveRoom() : leaveLocal());
</script>

<svelte:head><title>{title} · masa</title></svelte:head>

<div
  class={['end', { batak: match?.gameId === 'batak' && !online }]}
  data-testid="screen-result"
>
  {#if match}
    <div class="board" role="img" aria-label={t('endBoardLabel')}>
      {#if ui}
        {const { Final } = $derived(ui)}
        <Final view={match.view} seat={match.seat} names={match.names} />
      {/if}
    </div>
  {/if}
  <div class="paper">
    <h1 data-testid="result-title">{title}</h1>
    {#if match}
      {#if reason}
        <p class="reason" data-testid="result-reason">{reason}</p>
      {/if}
      {#if ui?.Standings}
        {const { Standings } = $derived(ui)}
        <div class="standings">
          <Standings view={match.view} seat={match.seat} names={match.names} />
        </div>
      {/if}
      {#if tally.length > 0}
        <div class="tally"><Tally rows={tally} /></div>
      {/if}
      {#if newTable}
        <p class="reason" role="status">{t('endNewTable')}</p>
      {/if}
      {#if table}<RoomChat />{/if}
      <div class="next">
        <Button variant="main" big testId="result-again" onclick={again}>
          {online && (!isHost || newTable)
            ? t('roomBackToTable')
            : t('endAgain')}
        </Button>
        {#if !online || isHost}
          <Button big testId="result-other" onclick={otherGame}>
            {t('endOtherGame')}
          </Button>
        {/if}
        <Button variant="quiet" testId="result-leave" onclick={leave}>
          {t('tableLeave')}
        </Button>
      </div>
    {:else}
      <p class="reason">{t('endEmptyBody')}</p>
      <div class="next">
        <Button testId="result-home" onclick={() => router.navigate('/')}>
          {t('actionHome')}
        </Button>
      </div>
    {/if}
  </div>
</div>

<GameChooser
  open={choosing}
  current={match?.gameId ?? ''}
  onchoose={(chosen) => {
    choosing = false;
    void onRoom((runtime) => runtime.changeGame(chosen as GameId));
  }}
  onclose={() => (choosing = false)}
/>

<style>
  .end {
    display: grid;
    grid-template-columns: min(100dvh - 110px, 52vw) minmax(0, 430px);
    align-items: center;
    justify-content: center;
    gap: 0 64px;
    min-height: 100dvh;
    padding: 24px 40px;
    overflow-x: clip;
  }
  .board {
    rotate: -1.5deg;
    filter: drop-shadow(0 9px 9px rgb(18 50 43 / 0.32));
  }
  .paper:only-child {
    grid-column: 1 / 3;
    text-align: center;
  }
  .paper:only-child .next {
    justify-content: center;
  }
  h1 {
    font-size: 58px;
    overflow-wrap: anywhere;
  }
  .reason {
    margin-top: 10px;
    font-size: 20px;
    font-weight: 600;
  }
  .standings {
    margin-top: 20px;
  }
  .tally {
    width: 312px;
    margin: 26px 0 0 -6px;
    rotate: 1.5deg;
    filter: drop-shadow(0 4px 4px rgb(18 50 43 / 0.3));
  }
  .next {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    margin-top: 26px;
  }
  @media (max-width: 1000px) and (orientation: landscape) {
    .end {
      gap: 0 32px;
      padding: 24px;
    }
    h1 {
      font-size: 44px;
    }
  }
  @media (orientation: portrait) {
    .end {
      grid-template-columns: 100%;
      align-content: space-between;
      gap: 12px;
      padding: 14px 18px 8px;
    }
    .paper {
      display: contents;
    }
    h1 {
      order: 1;
      font-size: 42px;
      text-align: center;
    }
    .reason {
      order: 2;
      margin: 0;
      font-size: 18px;
      text-align: center;
    }
    .board {
      order: 3;
      width: min(78vw, 34dvh);
      min-width: 210px;
      justify-self: center;
    }
    .standings {
      order: 4;
      justify-self: center;
      width: min(100%, 520px);
      margin: 0;
    }
    .tally {
      order: 5;
      justify-self: center;
      width: 232px;
      margin: 0;
    }
    .next {
      order: 6;
      justify-self: center;
      width: min(100%, 520px);
      margin: 0;
    }
    .next :global(.big) {
      flex: 1;
      min-height: 56px;
      padding: 0 12px;
      font-size: 20px;
      white-space: nowrap;
    }
    .next :global(.quiet) {
      width: 100%;
    }
  }

  @media (orientation: landscape) and (max-height: 650px) {
    .batak {
      grid-template:
        'board title' auto 'board reason' auto 'tally scores' auto 'tally next' auto / minmax(
          0,
          32vw
        )
        minmax(0, 54vw);
      gap: 8px 4vw;
      padding: 10px;
      place-content: center;
    }
    .batak .paper {
      display: contents;
    }
    .batak .board {
      grid-area: board;
      width: min(19dvh, 15vw);
      justify-self: center;
    }
    .batak h1 {
      grid-area: title;
      font-size: clamp(25px, 7.5dvh, 42px);
    }
    .batak .reason {
      grid-area: reason;
      margin: 0;
      font-size: 16px;
    }
    .batak .standings {
      grid-area: scores;
      margin: 3px 0;
      width: min(100%, 110dvh);
    }
    .batak .tally {
      grid-area: tally;
      margin: 0;
      justify-self: center;
      width: min(100%, 62dvh);
    }
    .batak .next {
      grid-area: next;
      gap: 4px;
      margin: 4px 0 0;
    }
    .batak .next :global(button) {
      padding: 0 8px;
      font-size: 17px;
      min-height: 44px;
    }
  }
  @media (orientation: portrait) and (max-height: 780px) {
    .batak {
      gap: 6px;
      padding: 8px 12px;
    }
    .batak h1 {
      font-size: 28px;
    }
    .batak .board {
      width: 19dvh;
      min-width: 0;
    }
    .batak .tally {
      width: 29dvh;
    }
    .batak .next {
      gap: 4px;
    }
    .batak .next :global(button) {
      font-size: 17px;
      min-height: 44px;
    }
  }
</style>
