<script lang="ts">
  import {
    backgammon,
    betweenGames,
    optionsOf,
    checkerCount,
    nextSteps,
    pipCount,
    playSteps,
    type BackgammonAction,
    type BackgammonEvent,
    type BackgammonView,
    type Dice,
    type Position,
    type Seat,
    type Step,
  } from '@masa/game-backgammon';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import Die from '../../art/Die.svelte';
  import { shortName } from '../../art/draw';
  import {
    checkerArt,
    checkersOf,
    lying,
    nextZ,
    ownPoint,
    standing,
    type Checker,
    type Place,
  } from '../../art/tavla';
  import TavlaBoard, {
    type Mark,
    type Spot,
  } from '../../art/TavlaBoard.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import { rollName } from './calls';
  import { diceLeft, routesFrom } from './turn';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    local = false,
    onshown,
  }: TableProps<BackgammonView, BackgammonAction, BackgammonEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /* Phones held upright: longer points and the troughs in the rails, for larger checkers. */
  const upright = new MediaQuery(
    '(max-width: 760px) and (orientation: portrait)',
    false,
  );
  const ownSide = $derived<Seat>(!shared && seat === 1 ? 1 : 0);

  let root = $state<HTMLElement>();
  let checkers = $state.raw<Checker[]>([]);
  /** The turn so far, and the checkers before each of its steps. */
  let staged = $state.raw<readonly Step[]>([]);
  let history = $state.raw<readonly Checker[][]>([]);
  /** The finished turn on its way; the board already shows it. */
  let sent: readonly Step[] | null = null;
  let picked = $state<Place | null>(null);
  let walking = $state(false);
  let sending = $state(false);
  let barred = $state.raw<readonly number[]>([]);
  let remark = $state('');
  let log = $state.raw<{ id: number; text: string }[]>([]);

  let cubes = $state<Die[]>([]);
  /** What the dice show, on whose side they lie, and which of them have been played. */
  let faces = $state.raw<readonly [number, number]>([6, 5]);
  let sides = $state.raw<readonly [Seat, Seat]>([0, 1]);
  let spent = $state.raw<readonly number[]>([]);

  function note(text: string): void {
    log = [{ id: (log[0]?.id ?? 0) + 1, text }, ...log].slice(0, 3);
  }
  const other = (owner: Seat): Seat => (owner === 0 ? 1 : 0);
  const on = (owner: Seat, at: Place) =>
    checkers.filter((item) => item.seat === owner && item.at === at);
  function put(checker: Checker, at: Place): void {
    const n = on(checker.seat, at).length;
    checkers = checkers.map((item) =>
      item.id === checker.id ? { ...item, at, n } : item,
    );
  }
  /** Lays a checker on top of the others before it moves, so that the way there can be seen. */
  async function raise(checker: Checker): Promise<void> {
    checkers = checkers.map((item) =>
      item.id === checker.id ? { ...item, z: nextZ() } : item,
    );
    await tick();
    // Its new place in the drawing has to be taken in, or the browser skips the glide.
    void root?.offsetWidth;
  }

  /** One checker, one die, on the board only. */
  async function walk(owner: Seat, { from, to, die }: Step): Promise<void> {
    const stack = on(owner, from);
    const runner = stack.reduce((a, b) => (b.n > a.n ? b : a));
    const victim = to === 'off' ? undefined : on(other(owner), to)[0];
    await raise(runner);
    put(runner, to);
    spent = [...spent, die];
    playSound(to === 'off' ? 'home' : 'piece', 0.2);
    await pause(290);
    if (!victim) return;
    await raise(victim);
    put(victim, 'bar');
    playSound('knock');
    note(t('tavlaHit', { player: names[owner]!, other: names[victim.seat]! }));
    await pause(420);
  }

  async function throwDice(owner: Seat, rolled: number | Dice): Promise<void> {
    spent = [];
    playSound('die');
    if (typeof rolled === 'number') {
      faces = owner === 0 ? [rolled, faces[1]] : [faces[0], rolled];
      sides = [0, 1];
      await tick();
      await cubes[owner]?.roll(rolled);
      return;
    }
    playSound('die', 0.05);
    faces = rolled;
    sides = [owner, owner];
    await tick();
    await Promise.all(rolled.map((value, i) => cubes[i]?.roll(value)));
  }

  async function animate({
    event: { action, seat: owner, rolled },
    before,
    after,
  }: {
    event: BackgammonEvent;
    before: BackgammonView;
    after: BackgammonView;
  }): Promise<void> {
    const player = names[owner]!;
    remark = '';
    if (action.type === 'roll' && rolled !== null) {
      if (betweenGames(before)) {
        checkers = checkersOf(after);
        forget();
        faces = [6, 5];
      }
      picked = null;
      await throwDice(owner, rolled);
      if (typeof rolled === 'number') {
        note(t('tavlaRolled', { player, roll: rolled }));
        if (owner === 0) return pause(400);
        remark =
          after.opening[1] === null
            ? t('tavlaTie', { value: rolled })
            : t('tavlaBegins', { player: names[after.turn]! });
        return pause(1300);
      }
      const roll = rollName($preferences.locale, rolled);
      if (after.rolled) {
        note(t('tavlaRolled', { player, roll }));
        return pause(owner === seat ? 0 : 350);
      }
      // Nothing can be played: say why and leave time to see it, then the turn passes.
      const shut = before.bar[owner] > 0;
      if (shut)
        barred = [...new Set(rolled)].map((die) =>
          owner === 0 ? 25 - die : die,
        );
      const mine = owner === seat && !shared;
      const other = { player, roll };
      remark = shut
        ? t(mine ? 'tavlaShutYou' : 'tavlaShut', other)
        : t(mine ? 'tavlaStuckYou' : 'tavlaStuck', other);
      note(t('tavlaPassed', { player, roll }));
      await pause(owner === seat ? 2800 : 2000);
      barred = [];
      return;
    }
    if (action.type === 'move') {
      const { steps } = action;
      if (JSON.stringify(sent) !== JSON.stringify(steps)) {
        if (staged.length > 0) checkers = checkersOf(before);
        for (const step of steps) await walk(owner, step);
        const left = diceLeft(before.rolled!, steps);
        if (left.length > 0 && !after.end)
          note(t('tavlaUnplayed', { player, dice: left.join(', ') }));
      }
      forget();
      // The dice are free for the next player.
      spent = [];
      await pause(owner === seat ? 0 : 200);
    }
  }
  function forget(): void {
    sent = null;
    staged = [];
    history = [];
    picked = null;
    remark = '';
  }
  function showDice(now: BackgammonView): void {
    const { rolled, opening, turn } = now;
    if (rolled) {
      faces = rolled;
      sides = [turn, turn];
    } else faces = [opening[0] ?? faces[0], opening[1] ?? faces[1]];
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<BackgammonView, BackgammonEvent>(view, events, {
    reduce: (now, event) => backgammon.reduceView(now, event, 0),
    animate,
    reset: (now) => {
      checkers = checkersOf(now);
      forget();
      spent = [];
      showDice(now);
    },
    onshown,
  });
  // svelte-ignore state_referenced_locally
  checkers = checkersOf(view);
  // svelte-ignore state_referenced_locally
  showDice(view);
  $effect(() => play.sync(view, events));

  const now = $derived(play.shown);
  const mine = $derived(
    seat !== null && now.turn === seat && !now.end && !play.moving,
  );
  const free = $derived(mine && !busy && !sending && !walking);
  const last = $derived(betweenGames(now));
  const canRoll = $derived(free && now.rolled === null && !last);
  const canAdvance = $derived(
    last &&
      seat !== null &&
      (local || now.turn === seat) &&
      !busy &&
      !sending &&
      !play.moving,
  );
  const position = $derived<Position>(
    now.rolled ? (playSteps(now, now.turn, now.rolled, staged) ?? now) : now,
  );
  const options = $derived(
    free && now.rolled ? nextSteps(now, now.turn, now.rolled, staged) : [],
  );
  const sources = $derived(new Set<Place>(options.map(({ from }) => from)));
  // A hit checker has to come in first, so it is already in the hand.
  const held = $derived<Place | null>(
    picked ?? (sources.has('bar') ? 'bar' : null),
  );
  const routes = $derived(
    free && now.rolled && held !== null && held !== 'off' && sources.has(held)
      ? routesFrom(now, now.turn, now.rolled, staged, held)
      : [],
  );

  const pointName = (at: number) => ownPoint(at, ownSide === 1);
  const targets: Mark[] = $derived(
    routes.map(({ to, steps, hits }) => ({
      at: to,
      far: steps.length > 1,
      label:
        to === 'off'
          ? t('tavlaBearOff')
          : t(hits.length > 0 ? 'tavlaHitOn' : 'tavlaMoveTo', {
              point: pointName(to),
              player: names[other(now.turn)]!,
            }),
    })),
  );
  const spots: Spot[] = $derived.by(() => {
    const label = (owner: Seat, at: Place, count: number) => {
      const params = { player: names[owner]!, count };
      if (at === 'bar') return t('tavlaOnBar', params);
      if (at === 'off') return t('tavlaOff', params);
      return t('tavlaPoint', { ...params, point: pointName(at) });
    };
    const source = (at: Place, text: string) => ({
      at,
      source: sources.has(at),
      label: sources.has(at) ? t('tavlaPickUp', { place: text }) : text,
    });
    const both = [other(ownSide), ownSide] as const;
    return [
      ...both.map((owner) => {
        const text = label(owner, 'bar', position.bar[owner]);
        return owner === now.turn
          ? { ...source('bar', text), seat: owner }
          : { at: 'bar' as const, seat: owner, label: text, source: false };
      }),
      // In the direction in which the player at the bottom moves.
      ...Array.from({ length: 24 }, (_, i) => {
        const at = pointName(24 - i);
        const count = position.board[at - 1]!;
        const text =
          count === 0
            ? t('tavlaEmpty', { point: pointName(at) })
            : label(count > 0 ? 0 : 1, at, Math.abs(count));
        return { ...source(at, text), seat: null };
      }),
      ...both.map((owner) => ({
        at: 'off' as const,
        seat: owner,
        label: label(owner, 'off', position.off[owner]),
        source: false,
      })),
    ];
  });

  const left = $derived(now.rolled ? diceLeft(now.rolled, staged) : []);
  const played = $derived.by(() => {
    const [a, b] = faces;
    if (a === b) return [spent.length > 1, spent.length > 3];
    return [spent.includes(a), spent.includes(b)];
  });
  const headline = $derived(
    now.turn === seat && !now.end && !shared
      ? t('turnYou')
      : t('turnOf', { player: names[now.turn]! }),
  );
  const hint = $derived.by(() => {
    if (last)
      return t('tavlaGamePoints', {
        player: names[last.winner]!,
        points: last.points,
      });
    if (remark) return remark;
    if (play.moving || !mine) return '';
    if (!now.rolled) {
      if (now.opening[1] === null) return t('tavlaOpening');
      return t('tavlaRollNow');
    }
    if (walking || sending) return '';
    const roll =
      staged.length === 0
        ? rollName($preferences.locale, now.rolled)
        : t('tavlaLeft', { dice: left.join(', ') });
    return t(
      sources.has('bar')
        ? 'tavlaEnter'
        : held === null
          ? 'tavlaPick'
          : 'tavlaWhere',
      { roll },
    );
  });

  $effect(() => {
    if (canRoll || canAdvance) offerFocus(root, '.roll button');
    else if (targets.length > 0) offerFocus(root, '[data-target]');
    else if (sources.size > 0) offerFocus(root, '[data-from]');
  });

  async function send(action: BackgammonAction): Promise<boolean> {
    sending = true;
    const { ok } = await act(action);
    sending = false;
    return ok;
  }
  function roll(): void {
    if (canRoll) void send({ type: 'roll' });
  }
  /** Walks a way of one or more dice. The turn goes off as one move when no die is left to play. */
  async function go(steps: readonly Step[]): Promise<void> {
    const owner = now.turn;
    const rolled = now.rolled!;
    const start: Position = now;
    walking = true;
    picked = null;
    for (const step of steps) {
      history = [...history, checkers];
      await walk(owner, step);
      staged = [...staged, step];
    }
    const over = nextSteps(start, owner, rolled, staged).length === 0;
    if (over) {
      const rest = diceLeft(rolled, staged);
      const won =
        playSteps(start, owner, rolled, staged)?.off[owner] === checkerCount;
      if (rest.length > 0 && !won) {
        remark = t('tavlaRest', { dice: rest.join(', ') });
        note(
          t('tavlaUnplayed', { player: names[owner]!, dice: rest.join(', ') }),
        );
        await pause(1700);
      }
      sent = staged;
      if (!(await send({ type: 'move', steps: [...staged] }))) {
        // Refused, for example while somebody is away: the last checker goes back.
        sent = null;
        remark = '';
        undo();
      }
    }
    walking = false;
  }
  function undo(): void {
    const before = history.at(-1);
    if (!before) return;
    checkers = before;
    history = history.slice(0, -1);
    staged = staged.slice(0, -1);
    spent = spent.slice(0, -1);
    picked = null;
  }
  function press(at: Place): void {
    if (!free) return;
    const way = routes.find(({ to }) => to === at);
    if (way) void go(way.steps);
    else picked = picked === at ? null : at;
  }
  function lift(at: Place | null): void {
    if (free) picked = at;
  }
  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') picked = null;
  }

  /* The dice lie in the tray at the thrower's right hand, on both sides of its star. */
  const spotOf = (i: number) => {
    const shape = upright.current ? standing : lying;
    const side = sides[i]!;
    const tray = shape.trays[side === ownSide ? 1 : 0];
    const turn = sides[0] !== sides[1] ? 0 : i === 0 ? -1 : 1;
    const x = tray + 300 + turn * (upright.current ? 150 : 132);
    const y = (shape.top + shape.bottom) / 2 + turn * 12;
    return {
      left: `${(100 * x) / shape.width}%`,
      top: `${(100 * y) / shape.height}%`,
    };
  };
</script>

{#snippet person(owner: Seat)}
  <section class="person">
    <h2>
      <svg viewBox="-48 -50 96 102" aria-hidden="true">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
        {@html checkerArt(owner)}
      </svg>
      {shortName(names[owner]!, 14)}
    </h2>
    <p class="pips" data-testid="tavla-pips-{owner}">
      {t('tavlaPips', { count: pipCount(position, owner) })}
    </p>
  </section>
{/snippet}

<svelte:window {onkeydown} />

<div class="table" bind:this={root}>
  <!-- Tea in a slim glass, seen from above. -->
  <svg class="tea" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle cx="5" cy="9" r="92" fill="#1b2a30" opacity=".22" />
    <circle r="92" fill="#fbf8f0" stroke="#4d4a42" stroke-width="2.5" />
    <circle
      r="80"
      fill="none"
      stroke="#b5281c"
      stroke-width="11"
      stroke-dasharray="15.7 9.4"
    />
    <circle r="62" fill="#efe9db" stroke="#c9c1ae" stroke-width="2" />
    <circle cx="4" cy="6" r="42" fill="#1b2a30" opacity=".2" />
    <circle r="41" fill="#e9eeea" stroke="#7f8d8a" stroke-width="2.5" />
    <circle r="34" fill="#9c3412" stroke="#6d210a" stroke-width="2.5" />
    <path
      d="M-22-12A25 25 0 0 1-4-25"
      fill="none"
      stroke="#e08a52"
      stroke-width="5"
      stroke-linecap="round"
    />
    <g stroke="#4d4a42" stroke-linejoin="round">
      <path
        d="M20 84L58 44"
        stroke="#4d5557"
        stroke-width="9"
        stroke-linecap="round"
      />
      <path
        d="M20 84L58 44"
        stroke="#cfd6d6"
        stroke-width="5"
        stroke-linecap="round"
      />
      <ellipse
        cx="64"
        cy="38"
        rx="13"
        ry="8"
        transform="rotate(-46 64 38)"
        fill="#cfd6d6"
        stroke="#4d5557"
        stroke-width="2.5"
      />
    </g>
  </svg>
  <div class="far">{@render person(other(ownSide))}</div>
  <div class="board">
    <TavlaBoard
      {checkers}
      {spots}
      {targets}
      {barred}
      mover={now.turn}
      picked={free ? held : null}
      doomed={[...new Set(routes.flatMap(({ hits }) => hits))]}
      flip={ownSide === 1}
      upright={upright.current}
      detail={upright.current ? 900 : 1500}
      label={t('tavlaBoard')}
      onspot={press}
      onlift={lift}
    >
      {#snippet dice()}
        {#each [0, 1] as i (i)}
          {const { left, top } = $derived(spotOf(i))}
          <button
            type="button"
            class={['die', { spent: played[i] }]}
            style:left
            style:top
            tabindex="-1"
            aria-hidden="true"
            disabled={!canRoll}
            data-testid="tavla-die"
            onclick={roll}
          >
            <Die
              bind:this={cubes[i]!}
              value={faces[i]!}
              rest={i === 0 ? 0.42 : 0.95}
              from={sides[i] === ownSide ? [60, 190] : [-60, -190]}
              still={$preferences.reducedMotion}
            />
          </button>
        {/each}
      {/snippet}
    </TavlaBoard>
  </div>
  <div class="near">{@render person(ownSide)}</div>
  <div class="middle">
    {#if now.series}
      <p class="score" data-testid="tavla-score">
        {t('tavlaScore', {
          first: shortName(names[ownSide]!, 14),
          a: now.series.score[ownSide],
          second: shortName(names[other(ownSide)]!, 14),
          b: now.series.score[other(ownSide)],
          target: optionsOf(now).target,
        })}
      </p>
    {/if}
    <p class="turn" data-testid="turn">
      {last ? t('tavlaGameOver') : headline}
    </p>
    <p class="hint" data-testid="tavla-hint">{hint}</p>
    <div class="roll">
      {#if canAdvance}
        <Button
          variant="main"
          big
          testId="tavla-next"
          onclick={() => void send({ type: 'roll' })}
        >
          {t('tavlaNext')}
        </Button>
      {:else if canRoll}
        <Button variant="main" big testId="tavla-roll" onclick={roll}>
          {t('tavlaRoll')}
        </Button>
      {:else if staged.length > 0 && free}
        <Button testId="tavla-undo" onclick={undo}>{t('tavlaUndo')}</Button>
      {/if}
    </div>
    <ul class="log">
      {#each log as entry (entry.id)}<li>{entry.text}</li>{/each}
    </ul>
    <p class="sr-only" aria-live="polite">{log[0]?.text} {headline}. {hint}</p>
  </div>
</div>

<style>
  .table {
    display: grid;
    grid-template-rows: auto 1fr auto;
    grid-template-columns:
      minmax(64px, 1fr)
      min((100dvh - 38px) * 1.2818, 100vw - 330px)
      minmax(230px, 1fr);
    height: 100dvh;
    overflow: hidden;
  }
  .tea {
    grid-row: 3;
    grid-column: 1;
    align-self: end;
    justify-self: center;
    width: min(84%, 190px);
    margin-bottom: 30px;
    overflow: visible;
  }
  .board {
    grid-row: 1 / 4;
    grid-column: 2;
    align-self: center;
  }
  .far,
  .middle,
  .near {
    grid-column: 3;
    min-width: 0;
    padding: 0 14px 0 26px;
  }
  .far {
    grid-row: 1;
    padding-top: 26px;
  }
  .middle {
    grid-row: 2;
    align-self: center;
    padding-block: 12px;
  }
  .near {
    grid-row: 3;
    padding-bottom: 26px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 26px;
  }
  h2 svg {
    flex: none;
    width: 34px;
    overflow: visible;
  }
  .pips {
    margin: 2px 0 0 44px;
    font-size: 16px;
  }
  .score {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 8px;
    overflow-wrap: anywhere;
  }
  .turn {
    font-weight: 800;
    font-stretch: 88%;
    font-size: 32px;
    line-height: 1.08;
    overflow-wrap: anywhere;
  }
  .hint {
    min-height: 2.7em;
    margin-top: 6px;
    font-size: 18px;
    line-height: 1.35;
  }
  .roll {
    min-height: 60px;
    margin-top: 12px;
  }
  .log {
    min-height: 76px;
    margin-top: 14px;
    font-size: 16px;
  }
  .log li + li {
    opacity: 0.82;
  }
  .die {
    position: absolute;
    width: 9.4%;
    padding: 0;
    border: 0;
    background: none;
    translate: -50% -50%;
    pointer-events: none;
    transition: filter 0.2s;
  }
  .die:enabled {
    pointer-events: auto;
    cursor: pointer;
  }
  .spent {
    filter: brightness(0.58);
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .far {
      padding-top: 12px;
    }
    .near {
      padding-bottom: 10px;
    }
    .middle {
      padding-block: 4px;
    }
    h2 {
      font-size: 20px;
    }
    .turn {
      font-size: 24px;
    }
    .hint {
      font-size: 16px;
    }
    .log,
    .tea {
      display: none;
    }
  }
  @media (orientation: portrait) {
    .table {
      grid-template-rows: minmax(56px, 0.45fr) auto auto minmax(150px, 1fr);
      grid-template-columns: 100%;
    }
    .tea {
      display: none;
    }
    .far,
    .middle,
    .near,
    .board {
      grid-column: 1;
    }
    .far {
      grid-row: 1;
      align-self: end;
      padding: 0 14px 8px 64px;
    }
    .board {
      grid-row: 2;
      justify-self: center;
      width: min(100vw, (100dvh - 262px) * 1.2818);
    }
    .near {
      grid-row: 3;
      padding: 8px 14px 0;
    }
    .middle {
      display: grid;
      grid-row: 4;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'score score'
        'turn roll'
        'hint roll'
        'log log';
      align-self: start;
      gap: 0 12px;
      padding: 12px 14px;
      overflow: hidden;
    }
    .person {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    h2 {
      font-size: 21px;
      white-space: nowrap;
    }
    h2 svg {
      width: 28px;
    }
    .pips {
      margin: 0;
      white-space: nowrap;
    }
    .turn {
      grid-area: turn;
      font-size: 27px;
    }
    .hint {
      grid-area: hint;
      min-height: 2.7em;
      margin-top: 4px;
    }
    .score {
      grid-area: score;
    }
    .roll {
      grid-area: roll;
      margin: 0;
    }
    .log {
      grid-area: log;
      min-height: 0;
      margin-top: 8px;
    }
    .die {
      width: 10%;
    }
  }
  @media (orientation: portrait) and (max-width: 760px) {
    .board {
      width: min(100vw, (100dvh - 254px) * 0.9345);
    }
    .die {
      width: 15%;
    }
  }
</style>
