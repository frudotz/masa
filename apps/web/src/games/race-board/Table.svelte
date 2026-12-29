<script lang="ts">
  import {
    cornerOf,
    moveTo,
    legalActions,
    raceBoard,
    optionsOf,
    sixLimit,
    trackIndex,
    trackLength,
    type RaceAction,
    type RaceEvent,
    type RaceView,
  } from '@masa/game-race-board';
  import type { MessageKey } from '@masa/i18n';
  import { onMount, tick } from 'svelte';
  import Die from '../../art/Die.svelte';
  import RaceBoard, { type Target } from '../../art/RaceBoard.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import { namesByCorner, pawnsOf, type SeatPawn } from './pawns';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<RaceView, RaceAction, RaceEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let root: HTMLElement;
  let die: Die;
  let pawns = $state.raw<SeatPawn[]>([]);
  let moving = $state<string | null>(null);
  let lifted = $state(false);
  let sending = $state(false);
  let picked: string | null = null;
  /** What the die shows, also after its turn. */
  let top = $state(1);
  /** Why the last roll moved nothing. */
  let remark = $state('');
  let log = $state.raw<{ id: number; text: string }[]>([]);

  function note(text: string): void {
    log = [{ id: (log[0]?.id ?? 0) + 1, text }, ...log].slice(0, 3);
  }

  function victims(match: RaceView, owner: number, progress: number) {
    const count = match.players.length;
    const cell = trackIndex(cornerOf(owner, count), progress);
    return pawns.filter(
      (pawn) =>
        pawn.seat !== owner &&
        cell !== null &&
        trackIndex(pawn.corner, pawn.progress) === cell,
    );
  }
  const put = (id: string, progress: number) =>
    (pawns = pawns.map((pawn) =>
      pawn.id === id ? { ...pawn, progress } : pawn,
    ));

  async function animate({
    event,
    before,
    after,
  }: {
    event: RaceEvent;
    before: RaceView;
    after: RaceView;
  }): Promise<void> {
    const { action, seat: owner, rolled } = event;
    const player = names[owner]!;
    if (action.type === 'roll' && rolled !== null) {
      remark = '';
      playSound('die');
      await die.roll(rolled);
      top = rolled;
      note(t('raceRolled', { player, value: rolled }));
      if (after.rolled === null) {
        remark =
          rolled === 6 && before.sixes === sixLimit - 1
            ? t('raceThirdSix')
            : t('raceStuck', { value: rolled });
        await pause(owner === seat ? 1100 : 500);
      }
      return;
    }
    if (action.type === 'move') {
      const to = moveTo(before, action.from, before.rolled!)!;
      // Pawns on one square are alike for the rules; the one that was pressed walks.
      const alike = pawns.filter(
        (item) => item.seat === owner && item.progress === action.from,
      );
      const pawn = alike.find((item) => item.id === picked) ?? alike[0]!;
      picked = null;
      const hit = victims(before, owner, to);
      moving = pawn.id;
      await tick();
      // With reduced motion the pawn goes straight to its square.
      const first = $preferences.reducedMotion ? to : action.from + 1;
      for (let at = first; at <= to; at++) {
        lifted = true;
        put(pawn.id, at);
        await pause(150);
        lifted = false;
        playSound('step');
        await pause(50);
      }
      for (const victim of hit) {
        playSound('knock');
        put(victim.id, 0);
        const more = !after.end && after.turn === owner && before.rolled !== 6;
        note(
          t(more ? 'raceHitMore' : 'raceHit', {
            player,
            other: names[victim.seat]!,
          }),
        );
        await pause(520);
      }
      if (to > trackLength && action.from <= trackLength) {
        playSound('home');
        note(t('raceHome', { player }));
      }
      moving = null;
      return;
    }
    const gone = action.type === 'remove-seat' ? action.seat : owner;
    pawns = pawns.filter((pawn) => pawn.seat !== gone);
    note(t('raceLeft', { player: names[gone]! }));
  }

  // The first props start the playback; later ones arrive through the effect below.
  // svelte-ignore state_referenced_locally
  const play = new Playback<RaceView, RaceEvent>(view, events, {
    reduce: (now, event) => raceBoard.reduceView(now, event, 0),
    animate,
    reset: (now) => (pawns = pawnsOf(now)),
    onshown,
  });
  // svelte-ignore state_referenced_locally
  pawns = pawnsOf(view);
  $effect(() => play.sync(view, events));

  const now = $derived(play.shown);
  const mine = $derived(
    seat !== null && now.turn === seat && !now.end && !play.moving,
  );
  const free = $derived(mine && !busy && !sending);
  const canRoll = $derived(free && now.rolled === null);
  const moves = $derived(
    free && now.rolled !== null
      ? legalActions(now).flatMap((action) =>
          action.type === 'move' ? [action] : [],
        )
      : [],
  );
  const reach = $derived(
    moves.map((move) => {
      const to = moveTo(now, move.from, now.rolled!)!;
      return { from: move.from, to, hit: victims(now, seat!, to)[0] };
    }),
  );
  const choices = $derived(
    new Map(
      reach.flatMap(({ from, hit }) => {
        const move =
          from === 0
            ? t('raceEnterPawn')
            : t('raceMovePawn', { value: now.rolled! });
        const label = hit
          ? t('raceMoveHits', { move, player: names[hit.seat]! })
          : move;
        return pawns
          .filter((pawn) => pawn.seat === seat && pawn.progress === from)
          .map((pawn) => [pawn.id, label] as const);
      }),
    ),
  );
  const targets: Target[] = $derived(
    reach.map(({ to, hit }) => ({
      corner: cornerOf(seat!, names.length),
      progress: to,
      hit: hit !== undefined,
    })),
  );

  const rules = $derived(optionsOf(now));
  // Still your turn while your own action is being shown.
  const headline = $derived(
    now.turn === seat && !now.end && !shared
      ? t('turnYou')
      : t('turnOf', { player: names[now.turn]! }),
  );
  const hint = $derived.by(() => {
    if (play.moving) return seat === now.turn ? remark : '';
    if (!mine) return '';
    if (now.rolled !== null) {
      const hit = reach.find((item) => item.hit)?.hit;
      return hit
        ? t('racePickHit', { value: now.rolled, player: names[hit.seat]! })
        : t('racePick', { value: now.rolled });
    }
    if (now.sixes > 0)
      return t(rules.hit === 'again' ? 'raceRollMore' : 'raceRollAgain');
    const own = now.pawns[seat!]!;
    return rules.tries > 1 &&
      own.includes(0) &&
      own.every((at) => at === 0 || at > trackLength)
      ? t('raceTriesLeft', { count: rules.tries - now.misses })
      : t('raceRollNow');
  });

  $effect(() => {
    if (canRoll) offerFocus(root, '.die');
    else if (choices.size > 0) offerFocus(root, '.pawn[role=button]');
  });

  async function send(action: RaceAction): Promise<void> {
    sending = true;
    await act(action);
    sending = false;
  }
  function roll(): void {
    if (canRoll) void send({ type: 'roll' });
  }
  function pick(id: string): void {
    const pawn = pawns.find((item) => item.id === id);
    if (!free || !pawn) return;
    picked = id;
    void send({ type: 'move', from: pawn.progress });
  }
  onMount(() => {
    if (view.rolled !== null) top = view.rolled;
  });
</script>

<div class="table" bind:this={root}>
  <div class="board">
    <RaceBoard
      {pawns}
      {choices}
      {targets}
      {moving}
      {lifted}
      names={namesByCorner(names)}
      turn={now.end ? null : cornerOf(now.turn, names.length)}
      bottom={cornerOf(shared ? 0 : (seat ?? 0), names.length)}
      label={t('raceBoard')}
      onpick={pick}
    />
  </div>
  <div class="side">
    <p class="turn" data-testid="turn">{headline}</p>
    <p class="hint">{hint}</p>
    <button
      type="button"
      class="die"
      aria-label={canRoll ? t('raceRoll') : t('raceDie', { value: top })}
      aria-disabled={!canRoll}
      data-testid="race-die"
      onclick={roll}
    >
      <Die bind:this={die} value={top} still={$preferences.reducedMotion} />
    </button>
    <ul class="log">
      {#each log as entry (entry.id)}<li>{entry.text}</li>{/each}
    </ul>
    <p class="sr-only" aria-live="polite">{log[0]?.text} {headline} {hint}</p>
  </div>
</div>

<style>
  .table {
    display: grid;
    grid-template-columns:
      minmax(64px, 1fr)
      min(100dvh - 58px, 100vw - 330px)
      minmax(230px, 1fr);
    height: 100dvh;
    overflow: hidden;
  }
  .board {
    grid-row: 1;
    grid-column: 2;
    align-self: center;
    filter: drop-shadow(0 10px 10px rgb(20 40 35 / 0.28));
  }
  .side {
    grid-row: 1;
    grid-column: 3;
    align-self: end;
    min-width: 0;
    padding: 28px 20px 28px 32px;
  }
  .turn {
    font-weight: 800;
    font-stretch: 88%;
    font-size: 32px;
    line-height: 1.08;
    overflow-wrap: anywhere;
  }
  .hint {
    min-height: 1.35em;
    margin-top: 6px;
    font-size: 18px;
    line-height: 1.35;
  }
  .die {
    display: block;
    width: 144px;
    margin: 10px 0 0 -14px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    background: none;
    cursor: pointer;
  }
  .die:focus-visible {
    border-radius: 20px;
  }
  .die[aria-disabled='true'] {
    cursor: default;
  }
  .log {
    min-height: 76px;
    margin-top: 14px;
    font-size: 18px;
  }
  .log li + li {
    opacity: 0.82;
  }
  @media (orientation: portrait) {
    .table {
      grid-template-rows: minmax(60px, 84px) auto 1fr;
      grid-template-columns: 100%;
    }
    .board {
      grid-row: 2;
      grid-column: 1;
      justify-self: center;
      width: min(100vw, 100dvh - 290px);
    }
    .side {
      display: grid;
      grid-row: 3;
      grid-template-columns: minmax(0, 1fr) 150px;
      grid-column: 1;
      align-self: center;
      justify-self: center;
      width: min(100%, 560px);
      gap: 0 8px;
      padding: 16px 18px 40px;
    }
    .turn {
      padding-top: 14px;
      font-size: 28px;
    }
    .die {
      grid-row: 1 / 4;
      grid-column: 2;
      width: 150px;
      margin: 4px 0 0;
    }
  }
</style>
