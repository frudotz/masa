<script lang="ts">
  import {
    bestPairs,
    bestSets,
    doublesForColour,
    isPair,
    isWinningLayout,
    layoutFor,
    legalActions,
    okey,
    okeyFace,
    type OkeyAction,
    type OkeyView,
    type OkeyViewEvent,
  } from '@masa/game-okey';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { tick, untrack } from 'svelte';
  import { innerHeight, innerWidth } from 'svelte/reactivity/window';
  import { shortName } from '../../art/draw';
  import {
    pileArt,
    rackHeight,
    rackSide,
    rackWidth,
    shelf,
  } from '../../art/okey';
  import OkeyRack from '../../art/OkeyRack.svelte';
  import OkeyRackBack from '../../art/OkeyRackBack.svelte';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import HandResult from './HandResult.svelte';
  import { faceOfTile, tileName } from './names';
  import {
    belongs,
    beside,
    fit,
    flow,
    follow,
    forget,
    groupsOf,
    keep,
    narrow,
    put,
    quarters,
    recall,
    step,
    wide,
    type Rack,
  } from './rack';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<OkeyView, OkeyAction, OkeyViewEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /* ---- where things lie ---- */

  const space = $derived.by(() => {
    const W = innerWidth.current ?? 1280;
    const H = innerHeight.current ?? 800;
    const upright = H > W;
    const phone = upright && W < 590;
    // Beside the rack there is room for the buttons that sort it, if the page is wide.
    const beside = upright ? 0 : Math.min(Math.max(72, 0.1 * W), 130);
    const units = phone ? narrow : wide;
    const tile = Math.min(
      (W - 2 * beside - (phone ? 1 : 12)) / rackWidth(units),
      ((upright ? 0.3 : 0.44) * H) / rackHeight,
      112,
    );
    const field = H - rackHeight * tile - (upright ? 128 : 0);
    const small = Math.min(
      upright ? 0.128 * W : 0.95 * tile,
      (field - (upright ? 130 : 44)) / (upright ? 4.6 : 3.65),
      104,
    );
    return { W, H, upright, units, tile, small, beside };
  });
  const { units } = $derived(space);

  /* ---- the own rack ---- */

  /** Gone when somebody leaves the table in the middle of a move. */
  let root: HTMLElement | undefined;
  let stage = $state.raw(untrack(() => view));
  let rack = $state.raw<Rack>([]);
  /** Thrown, but not confirmed yet. */
  let gone = $state<number | null>(null);
  /** Where a tile that was dragged from the pile or the corner shall stand. */
  let wish: { row: number; x: number } | null = null;

  /** Brings the rack in line with the hand and remembers it on this device. */
  function hold(hand: readonly number[]): void {
    gone = null;
    if (hand.length === 0) {
      rack = [];
      return;
    }
    const half = Math.ceil(hand.length / 2);
    const old = belongs(rack, hand)
      ? rack
      : (recall(hand) ?? flow([hand.slice(0, half), hand.slice(half)], units));
    const fresh = hand.filter((tile) => !old.some(([id]) => id === tile));
    let next = follow(old, hand, units);
    if (wish && fresh.length === 1)
      next = put(fit(next, units), fresh[0]!, wish.row, wish.x, units);
    wish = null;
    rack = next;
    keep(next);
  }
  function arrange(next: Rack): void {
    if (next === rack) return;
    rack = next;
    keep(next);
  }
  const shown = $derived(fit(rack, units).filter(([tile]) => tile !== gone));
  const spotOf = (row: number, x: number) => ({
    x: rackSide(units) + x / quarters,
    y: row * shelf.pitch + shelf.above,
  });
  /** In reading order, for the arrow keys and for those who hear the rack. */
  const inOrder = $derived(
    [...shown].sort((a, b) => a[1] - b[1] || a[2] - b[2]),
  );

  /* ---- what happens ---- */

  let note = $state('');
  /** Why the hand is not finished, until the next thing happens. */
  let problem = $state('');
  let picked = $state<number | null>(null);
  let sending = $state(false);
  let count = 0;
  /** A tile on its way to somebody else's rack. */
  let flight = $state.raw<{
    key: number;
    tile: number | null;
    from: string;
    to: string;
  } | null>(null);
  /** The last tile in a corner or on the rack came from there. */
  let landed = $state.raw<{ tile: number; from: string } | null>(null);

  const left = (owner: number) => (owner + 3) % 4;
  const me = $derived(seat ?? 0);
  const middleOf = (selector: string) => {
    const box = root?.querySelector(selector)?.getBoundingClientRect();
    const own = root?.getBoundingClientRect();
    return (
      box &&
      own && {
        x: box.x - own.x + box.width / 2,
        y: box.y - own.y + box.height / 2,
      }
    );
  };
  function way(from: string, to: string): string | null {
    const a = middleOf(from);
    const b = middleOf(to);
    return a && b && !$preferences.reducedMotion
      ? `${a.x - b.x}px ${a.y - b.y}px`
      : null;
  }
  const placeOf = (owner: number) =>
    owner === seat ? '[data-rack]' : `[data-place="${owner}"]`;
  const corner = (owner: number) => `[data-corner="${owner}"]`;

  async function carry(
    tile: number | null,
    from: string,
    to: string,
  ): Promise<void> {
    const a = middleOf(from);
    const b = middleOf(to);
    if (!a || !b || $preferences.reducedMotion) return pause(180);
    flight = {
      key: count++,
      tile,
      from: `${a.x}px ${a.y}px`,
      to: `${b.x}px ${b.y}px`,
    };
    await pause(290);
    flight = null;
  }

  async function animate({
    event: { action, actor, drawn },
    before,
    after,
  }: {
    event: OkeyViewEvent;
    before: OkeyView;
    after: OkeyView;
  }): Promise<void> {
    const player = names[actor]!;
    const wild = okeyFace(after.table.indicator);
    const own = actor === seat && before.hand.length > 0;
    landed = null;
    problem = '';
    if (action.type === 'draw' || action.type === 'take') {
      const from = action.type === 'draw' ? '[data-pile]' : corner(left(actor));
      note =
        action.type === 'draw'
          ? t('okeyDrew', { player })
          : t('okeyTook', { player, tile: tileName(t, drawn!, wild) });
      if (!own) {
        const table = { ...after.table, sizes: before.table.sizes };
        const flying = carry(
          action.type === 'take' ? drawn : null,
          from,
          placeOf(actor),
        );
        stage = { ...after, table };
        await flying;
        stage = after;
        playSound('step');
        return pause(170);
      }
      const start = middleOf(from);
      const dropped = wish !== null;
      stage = after;
      hold(after.hand);
      playSound('step', 0.1);
      await tick();
      const end = middleOf(`[data-tile="${drawn}"]`);
      if (start && end && !dropped && !$preferences.reducedMotion) {
        landed = {
          tile: drawn!,
          from: `${start.x - end.x}px ${start.y - end.y}px`,
        };
        await pause(250);
      }
      return;
    }
    if (action.type === 'discard' || action.type === 'finish') {
      const goal =
        action.type === 'finish' ? '[data-indicator]' : corner(actor);
      const held = `[data-tile="${action.tile}"]`;
      const from = own
        ? root?.querySelector(held) && way(held, goal)
        : way(placeOf(actor), goal);
      note = t('okeyThrew', { player, tile: tileName(t, action.tile, wild) });
      picked = null;
      if (action.type === 'finish') {
        finishing = action.tile;
        if (from) landed = { tile: action.tile, from };
        if (own) gone = action.tile;
        playSound('knuckles', 0.15);
        note = t('okeyWonHand', { player });
        // The tile lies on the indicator for a moment before the rack is turned round.
        await pause(1300);
        finishing = null;
        stage = after;
        hold(after.hand);
        // The score paper of the match comes when this has been read.
        await pause(after.table.end ? 2600 : 300);
        return;
      }
      stage = after;
      if (from) landed = { tile: action.tile, from };
      if (own) hold(after.hand);
      playSound('piece', from ? 0.2 : 0);
      return pause(own ? 200 : 460);
    }
    if (action.type === 'show') {
      note = t('okeyShowed', { player });
      playSound('knuckles');
      stage = after;
      return pause(own ? 300 : 1300);
    }
    if (action.type === 'deal') {
      note = t('okeyDealt', { hand: after.table.hand });
      for (let i = 0; i < 4; i++) playSound('deal', i * 0.07);
      stage = after;
      rack = [];
      hold(after.hand);
      return pause(400);
    }
    if (action.type === 'resign') note = t('okeyResigned', { player });
    stage = after;
    if (after.table.end) await pause(500);
  }
  let finishing = $state<number | null>(null);

  // svelte-ignore state_referenced_locally
  const play = new Playback<OkeyView, OkeyViewEvent>(view, events, {
    reduce: (now, event) => okey.reduceView(now, event, 0),
    animate,
    reset(now) {
      stage = now;
      picked = null;
      drag = null;
      landed = null;
      finishing = null;
      hold(now.hand);
    },
    onshown,
  });
  // svelte-ignore state_referenced_locally
  hold(view.hand);
  $effect(() => play.sync(view, events));
  $effect(() => {
    if (stage.table.end) forget(untrack(() => rack.map(([tile]) => tile)));
  });

  /* ---- what can be done ---- */

  const table = $derived(stage.table);
  const wild = $derived(okeyFace(table.indicator));
  const over = $derived(table.phase === 'over' && table.result !== null);
  const mine = $derived(
    seat !== null && !over && !table.end && table.turn === seat,
  );
  const free = $derived(
    mine && !play.moving && !busy && !sending && stage.hand.length > 0,
  );
  const drawing = $derived(free && table.phase === 'draw');
  const throwing = $derived(free && table.phase === 'discard');
  const canDraw = $derived(drawing && table.stock > 0);
  const offered = $derived(table.discards[left(me)]!.at(-1) ?? null);
  const canTake = $derived(drawing && offered !== null);
  const canShow = $derived(
    free && legalActions(stage).some(({ type }) => type === 'show'),
  );

  async function send(action: OkeyAction): Promise<void> {
    if (sending) return;
    sending = true;
    problem = '';
    const { ok } = await act(action);
    sending = false;
    if (!ok) {
      gone = null;
      wish = null;
    }
  }
  const draw = () => canDraw && void send({ type: 'draw' });
  const take = () => canTake && void send({ type: 'take' });

  function throwTile(tile: number, dropped = false): void {
    if (!throwing) return;
    picked = null;
    if (dropped) gone = tile;
    void send({ type: 'discard', tile });
  }
  /** The arrangement counts first, as at a real table. If it does not hold, any other may. */
  function finish(tile: number, dropped = false): void {
    if (!throwing) return;
    const groups = groupsOf(shown.filter(([id]) => id !== tile));
    const sets = isWinningLayout(groups, wild)
      ? groups
      : layoutFor(stage.hand, tile, table.indicator);
    if (sets) {
      picked = null;
      if (dropped) gone = tile;
      void send({ type: 'finish', tile, sets });
      return;
    }
    const rest = stage.hand.filter((id) => id !== tile);
    const pairs = groups.filter((group) => isPair(group, wild)).length;
    problem =
      pairs > 4
        ? t('okeyPairsShort', { count: pairs })
        : t('okeyLoose', { count: bestSets(rest, wild).rest.length });
  }
  function sort(kind: 'runs' | 'pairs'): void {
    const best = kind === 'runs' ? bestSets : bestPairs;
    const { sets, rest } = best(stage.hand, wild);
    // What is left over lies by colour.
    const loose: number[][] = [];
    for (const tile of rest) {
      const last = loose.at(-1)?.at(-1);
      const alike =
        last !== undefined &&
        faceKind(last) === faceKind(tile) &&
        loose.length > 0;
      if (alike) loose.at(-1)!.push(tile);
      else loose.push([tile]);
    }
    const groups = [...sets, ...loose];
    // Too many heaps for a phone: then all that is loose moves together.
    const apart = flow(groups, units);
    arrange(
      groupsOf(apart).length === groups.length
        ? apart
        : flow([...sets, rest], units),
    );
    picked = null;
    playSound('deal');
  }
  const faceKind = (tile: number) =>
    tile > 103 || tile % 52 === wild ? 9 : Math.floor((tile % 52) / 13);

  /* ---- hands on the tiles ---- */

  type Drag = {
    /** Null is a blank tile from the pile. */
    readonly tile: number | null;
    readonly from: 'rack' | 'pile' | 'left';
    readonly id: number;
    readonly start: readonly [number, number];
    /** From the pointer to the middle of the tile. */
    readonly grip: readonly [number, number];
    readonly at: readonly [number, number];
    readonly moved: boolean;
  };
  let drag = $state.raw<Drag | null>(null);
  let dragged = false;
  const lifting = $derived(drag?.moved ? drag : null);

  function grab(
    event: PointerEvent & { currentTarget: HTMLElement },
    from: Drag['from'],
    tile: number | null,
  ): void {
    dragged = false;
    if (event.button !== 0 || drag) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = [event.clientX, event.clientY] as const;
    const grip =
      from === 'pile'
        ? ([0, 0] as const)
        : ([
            box.x + box.width / 2 - at[0],
            box.y + box.height / 2 - at[1],
          ] as const);
    drag = {
      tile,
      from,
      id: event.pointerId,
      start: at,
      grip,
      at,
      moved: false,
    };
  }
  function onpointermove(event: PointerEvent): void {
    if (event.pointerId !== drag?.id) return;
    const at = [event.clientX, event.clientY] as const;
    const far = Math.hypot(at[0] - drag.start[0], at[1] - drag.start[1]) > 6;
    if (!drag.moved && !far) return;
    if (!drag.moved) picked = null;
    drag = { ...drag, at, moved: true };
  }
  const inside = (selector: string, x: number, y: number, slack = 0) => {
    const box = root?.querySelector(selector)?.getBoundingClientRect();
    return (
      !!box &&
      x > box.left - slack &&
      x < box.right + slack &&
      y > box.top - slack &&
      y < box.bottom + slack
    );
  };
  /** Row and left edge, in quarters, of a tile with its middle there. */
  function standAt(x: number, y: number): { row: number; x: number } {
    const box = root!.querySelector('[data-rack]')!.getBoundingClientRect();
    return {
      row: y - box.top < box.height / 2 ? 0 : 1,
      x:
        ((x - box.left) / space.tile - rackSide(units)) * quarters -
        quarters / 2,
    };
  }
  function onpointerup(event: PointerEvent): void {
    if (event.pointerId !== drag?.id) return;
    const { tile, from, at, grip, moved } = drag;
    drag = null;
    if (!moved) return;
    dragged = true;
    if (event.type !== 'pointerup') return;
    const [px, py] = at;
    const [x, y] = [px + grip[0], py + grip[1]];
    const onRack = inside('[data-rack]', x, y, 20);
    if (from !== 'rack') {
      if (!onRack) return;
      wish = standAt(x, y);
      if (from === 'pile') draw();
      else take();
    } else if (tile !== null) {
      const spot = (selector: string) =>
        inside(selector, x, y, 10) || inside(selector, px, py, 4);
      if (spot(corner(me))) throwTile(tile, true);
      else if (spot('[data-indicator]')) finish(tile, true);
      else if (onRack) {
        const stand = standAt(x, y);
        arrange(put(fit(rack, units), tile, stand.row, stand.x, units));
        playSound('step');
      }
    }
  }
  /** The click that ends a drag has already done its work. */
  function click(work: () => void): () => void {
    return () => {
      if (!dragged) work();
      dragged = false;
    };
  }

  const focusTile = (tile: number) =>
    void tick().then(() =>
      root
        ?.querySelector<HTMLElement>(`[data-tile="${tile}"]`)
        ?.focus({ preventScroll: true }),
    );
  function pressTile(event: MouseEvent, tile: number): void {
    if (dragged) {
      dragged = false;
      return;
    }
    problem = '';
    if (picked === null || picked === tile) {
      picked = picked === tile ? null : tile;
      return;
    }
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const side =
      event.detail === 0 || event.clientX > box.x + box.width / 2
        ? 'right'
        : 'left';
    const moving = picked;
    picked = null;
    arrange(beside(fit(rack, units), moving, tile, side, units));
    playSound('step');
  }
  function pressRack(event: MouseEvent): void {
    if (dragged) {
      dragged = false;
      return;
    }
    if (picked === null) return;
    const stand = standAt(event.clientX, event.clientY);
    arrange(put(fit(rack, units), picked, stand.row, stand.x, units));
    picked = null;
    playSound('step');
  }

  /** The one tile that the tab key reaches; the arrow keys go on from there. */
  let last = $state<number | null>(null);
  const stop = $derived(
    picked ??
      (shown.some(([tile]) => tile === last) ? last : inOrder[0]?.[0]) ??
      null,
  );
  function onkeydown(event: KeyboardEvent, tile: number): void {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const row = { ArrowUp: 0, ArrowDown: 1 }[event.key];
    if (by === undefined && row === undefined) return;
    event.preventDefault();
    const own = shown.find(([id]) => id === tile)!;
    if (picked === tile) {
      const now = fit(rack, units);
      if (by !== undefined) arrange(step(now, tile, by as 1 | -1, units));
      else if (row !== own[1]) arrange(put(now, tile, row!, own[2], units));
      focusTile(tile);
      return;
    }
    if (by !== undefined) {
      const next = inOrder[inOrder.indexOf(own) + by];
      if (next) focusTile(next[0]);
      return;
    }
    const others = inOrder.filter((item) => item[1] === row);
    if (row === own[1] || others.length === 0) return;
    focusTile(
      others.reduce((a, b) =>
        Math.abs(b[2] - own[2]) < Math.abs(a[2] - own[2]) ? b : a,
      )[0],
    );
  }
  function onescape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    picked = null;
    drag = null;
  }

  $effect(() => {
    const goal = throwing
      ? '[data-rack] [tabindex="0"]'
      : canDraw || canTake
        ? '[data-next]'
        : over
          ? '.next button'
          : null;
    if (goal) void tick().then(() => offerFocus(root, goal));
  });

  /* ---- words ---- */

  const name = (tile: number) => tileName(t, tile, wild);
  const place = (tile: number) => {
    const [, row] = shown.find(([id]) => id === tile)!;
    const inRow = inOrder.filter((item) => item[1] === row);
    return t(row === 0 ? 'okeyUpper' : 'okeyLower', {
      place: inRow.findIndex(([id]) => id === tile) + 1,
    });
  };
  const headline = $derived(
    finishing !== null
      ? note
      : over || table.end
        ? ''
        : mine && !shared
          ? t('turnYou')
          : t('turnOf', { player: names[table.turn]! }),
  );
  const line = $derived.by(() => {
    if (finishing !== null) return '';
    if (problem) return problem;
    if (!free) return note;
    if (drawing)
      return table.stock === 0
        ? t('okeyLastTake')
        : t(canTake ? 'okeyDrawOrTake' : 'okeyDraw');
    return t(picked === null ? 'okeyThrowOne' : 'okeyWhere');
  });
  /* The way round is that of the coffee house: the next player sits to the right. */
  const rivals = $derived(
    (['right', 'far', 'left'] as const).map((side, i) => ({
      side,
      owner: (me + i + 1) % 4,
    })),
  );
  const pile = $derived(pileArt(table.stock, space.upright ? 5 : 10));
  const beforeIndicator = $derived(
    t('okeyIndicator', {
      tile: tileName(t, table.indicator),
      okey: tileName(t, wild),
    }),
  );
</script>

<svelte:window
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
  onkeydown={onescape}
/>

{#snippet spot(owner: number)}
  {const thrown = $derived(table.discards[owner]!)}
  {const top = $derived(thrown.at(-1) ?? null)}
  {const takes = $derived(owner === left(me) && canTake)}
  {const throws = $derived(owner === me && throwing && picked !== null)}
  {const under = $derived(
    lifting?.from === 'left' && owner === left(me)
      ? thrown.slice(0, -1)
      : thrown,
  )}
  {const label = $derived(
    throws
      ? t('okeyThrow', { tile: name(picked!) })
      : top === null
        ? t('okeySpotEmpty', { player: names[owner]! })
        : takes
          ? t('okeyTake', { tile: name(top) })
          : t('okeySpot', { player: names[owner]!, tile: name(top) }),
  )}
  <svelte:element
    this={owner === me || owner === left(me) ? 'button' : 'div'}
    type={owner === me || owner === left(me) ? 'button' : undefined}
    role={owner === me || owner === left(me) ? undefined : 'img'}
    class={[
      'spot',
      {
        ready: throws || (throwing && lifting?.from === 'rack' && owner === me),
        offer: takes,
      },
    ]}
    aria-label={label}
    aria-disabled={owner === me || owner === left(me)
      ? !(takes || throws)
      : undefined}
    data-corner={owner}
    data-own={owner === me ? '' : undefined}
    data-next={takes && !canDraw ? '' : undefined}
    data-testid="okey-corner-{owner}"
    onpointerdown={(event: PointerEvent & { currentTarget: HTMLElement }) =>
      takes && grab(event, 'left', top)}
    onclick={click(() => {
      if (throws) throwTile(picked!);
      else if (takes) take();
    })}
  >
    {#each under.slice(-2) as tile, i (tile)}
      <span
        class={['lying', { fresh: landed?.tile === tile }]}
        style:rotate="{((tile * 7) % 9) - 4}deg"
        style:--from={landed?.tile === tile ? landed.from : undefined}
        data-thrown={i === under.slice(-2).length - 1 ? tile : undefined}
      >
        <OkeyTile face={faceOfTile(tile)} wild={tile % 52 === wild} />
      </span>
    {/each}
  </svelte:element>
{/snippet}

{#snippet person(owner: number, side: 'left' | 'right' | 'far')}
  <div
    class={['person', side, { turn: table.turn === owner && !table.end }]}
    aria-current={table.turn === owner && !table.end ? 'true' : undefined}
    data-testid="okey-rival-{owner}"
  >
    <span class="name">{shortName(names[owner]!, 14)}</span>
    <span class="points">
      {t('okeyPoints', { count: table.scores[owner]! })}
    </span>
    <span class="sr-only">
      {t('okeyTiles', { count: table.sizes[owner]! })}
    </span>
  </div>
{/snippet}

<div
  bind:this={root}
  data-testid="okey-table"
  data-ask={drawing
    ? 'draw'
    : throwing
      ? 'discard'
      : over && !play.moving && !busy
        ? 'deal'
        : null}
  class={['okey', { upright: space.upright, held: lifting !== null }]}
  style:--t="{space.tile}px"
  style:--s="{space.small}px"
  style:--beside="{space.beside}px"
>
  {#if over}
    <HandResult
      {table}
      {names}
      busy={busy || play.moving || sending}
      ondeal={() => send({ type: 'deal' })}
    />
  {:else}
    <div class="field" role="group" aria-label={t('okeyRivals')}>
      {#each rivals as { side, owner } (side)}
        <span class="board {side}" data-place={owner}>
          <OkeyRackBack count={table.sizes[owner]!} upright={side !== 'far'} />
        </span>
      {/each}
      {@render person((me + 2) % 4, 'far')}
      <div class="side left">
        {@render spot((me + 2) % 4)}
        {@render person((me + 3) % 4, 'left')}
        {@render spot((me + 3) % 4)}
      </div>
      <div class="side right">
        {@render spot((me + 1) % 4)}
        {@render person((me + 1) % 4, 'right')}
        {@render spot(me)}
      </div>

      <div class="middle">
        <button
          type="button"
          class={['pile', { ready: canDraw }]}
          aria-label={t(canDraw ? 'okeyPile' : 'okeyPileIdle', {
            count: table.stock,
          })}
          aria-disabled={!canDraw}
          data-pile
          data-next={canDraw ? '' : undefined}
          data-testid="okey-pile"
          onpointerdown={(event) => canDraw && grab(event, 'pile', null)}
          onclick={click(draw)}
        >
          <svg viewBox="0 0 {pile.width} {pile.height}" aria-hidden="true">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
            {@html pile.art}
          </svg>
        </button>
        <button
          type="button"
          class={[
            'indicator',
            {
              ready: throwing && (picked !== null || lifting?.from === 'rack'),
            },
          ]}
          aria-label={throwing && picked !== null
            ? `${t('okeyFinish', { tile: name(picked) })}. ${beforeIndicator}`
            : beforeIndicator}
          aria-disabled={!(throwing && picked !== null)}
          data-indicator={table.indicator}
          data-testid="okey-indicator"
          onclick={click(() => picked !== null && finish(picked))}
        >
          <span class="lying">
            <OkeyTile face={faceOfTile(table.indicator)} />
          </span>
          {#if finishing !== null}
            <span
              class={['lying', 'last', { fresh: landed !== null }]}
              style:--from={landed?.from}
            >
              <OkeyTile
                face={faceOfTile(finishing)}
                wild={finishing % 52 === wild}
              />
            </span>
          {/if}
        </button>
      </div>

      <div class="status">
        <p class="headline" data-testid="turn">{headline}</p>
        <p class="line" data-testid="okey-line">
          {line}
          {#if doublesForColour(table)}
            <strong data-testid="okey-colour-hand">
              {t('okeyColourHand')}
            </strong>
          {/if}
        </p>
        <p class="sr-only" aria-live="polite">
          {free && !problem ? note : ''}
          {headline}
          {line}
        </p>
      </div>
    </div>

    <div class="own">
      <div class="tools">
        <Button testId="okey-sort-runs" onclick={() => sort('runs')}>
          {t('okeySortRuns')}
        </Button>
        <Button testId="okey-sort-pairs" onclick={() => sort('pairs')}>
          {t('okeySortPairs')}
        </Button>
      </div>
      <!-- The tiles are the buttons; a press beside them only names a place. -->
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <div class="rack" data-rack data-testid="okey-rack" onclick={pressRack}>
        <OkeyRack {units} detail={space.upright ? 780 : 1300}>
          <ul aria-label={t('okeyRack')} aria-describedby="okey-rack-help">
            {#each inOrder as [tile, row, x] (tile)}
              {const at = $derived(spotOf(row, x))}
              {const held = $derived(lifting?.tile === tile)}
              <li
                class={{
                  picked: picked === tile,
                  away: held,
                  fresh: landed?.tile === tile,
                }}
                style:translate="calc(var(--t) * {at.x}) calc(var(--t) * {at.y})"
                style:--from={landed?.tile === tile ? landed.from : undefined}
              >
                <button
                  type="button"
                  aria-pressed={picked === tile}
                  aria-label="{name(tile)}, {place(tile)}"
                  tabindex={tile === stop ? 0 : -1}
                  data-tile={tile}
                  data-testid="okey-tile"
                  onpointerdown={(event) => grab(event, 'rack', tile)}
                  onclick={(event) => {
                    event.stopPropagation();
                    pressTile(event, tile);
                  }}
                  onkeydown={(event) => onkeydown(event, tile)}
                  onfocus={() => (last = tile)}
                >
                  <OkeyTile face={faceOfTile(tile)} wild={tile % 52 === wild} />
                </button>
              </li>
            {/each}
          </ul>
        </OkeyRack>
      </div>
      <p class="sr-only" id="okey-rack-help">{t('okeyRackHelp')}</p>
      <div class="calls">
        <span class="points" data-testid="okey-own-points">
          {t('okeyPoints', { count: table.scores[me]! })}
        </span>
        {#if canShow}
          <Button testId="okey-show" onclick={() => send({ type: 'show' })}>
            {t('okeyShow')}
          </Button>
        {:else if drawing && table.stock === 0}
          <Button testId="okey-pass" onclick={() => send({ type: 'pass' })}>
            {t('okeyPass')}
          </Button>
        {/if}
      </div>
    </div>
  {/if}

  {#if flight}
    {#key flight.key}
      <span
        class="flight"
        style:--from={flight.from}
        style:--to={flight.to}
        aria-hidden="true"
      >
        <OkeyTile
          face={flight.tile === null ? null : faceOfTile(flight.tile)}
        />
      </span>
    {/key}
  {/if}
  {#if lifting}
    <span
      class="hand"
      style:left="{lifting.at[0] + lifting.grip[0]}px"
      style:top="{lifting.at[1] + lifting.grip[1]}px"
      aria-hidden="true"
    >
      <OkeyTile
        face={lifting.tile === null ? null : faceOfTile(lifting.tile)}
        wild={lifting.tile !== null && lifting.tile % 52 === wild}
      />
    </span>
  {/if}
</div>

<style>
  .okey {
    position: relative;
    display: grid;
    grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
    height: 100dvh;
    overflow: clip;
  }
  .okey:has(> :global(.over)) {
    grid-template-rows: 100%;
  }
  .held {
    cursor: grabbing;
  }

  /* ---- the table ---- */
  .field {
    --strip: clamp(24px, 3.4vw, 46px);
    position: relative;
    display: grid;
    grid-template:
      'far far far' auto
      'left middle right' minmax(0, 1fr)
      'left status right' auto / auto minmax(0, 1fr) auto;
    min-height: 0;
    padding: 0 calc(var(--strip) + 14px) 10px;
  }
  .board {
    position: absolute;
  }
  .board.far {
    --long: min(38vw, 420px, 50dvh);
    top: 8px;
    left: 50%;
    translate: -50%;
  }
  .board.left,
  .board.right {
    --long: calc(var(--strip) / 0.135);
    top: 54%;
    translate: 0 -50%;
  }
  .board.left {
    --turn: -90deg;
    left: 8px;
  }
  .board.right {
    --turn: 90deg;
    right: 8px;
  }
  .person.far {
    grid-area: far;
    justify-self: center;
    margin-top: calc(14px + min(38vw, 420px, 50dvh) * 0.135);
  }
  .person {
    line-height: 1.15;
    text-align: center;
  }
  .person.far,
  .person.far .name {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }
  .name {
    display: block;
    font-size: clamp(16px, 2.6vh, 24px);
    font-weight: 700;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .points {
    display: block;
    font-size: clamp(15px, 2.2vh, 19px);
    white-space: nowrap;
  }
  .turn .name {
    text-decoration: underline;
    text-decoration-thickness: 4px;
    text-underline-offset: 5px;
  }

  .side {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    width: max(calc(var(--s) * 1.5), 72px);
    padding-top: 4px;
  }
  .side.left {
    grid-area: left;
  }
  .side.right {
    grid-area: right;
  }

  .spot,
  .indicator,
  .pile {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
  }
  .spot {
    position: relative;
    flex: none;
    width: max(calc(var(--s) * 1.18), 44px);
    height: calc(var(--s) * 1.64);
    border: 2px solid #123c30;
    background: #1a4d3e;
    border-radius: calc(var(--s) * 0.16);
  }
  .lying {
    position: absolute;
    top: 50%;
    left: 50%;
    width: var(--s);
    margin: calc(var(--s) * -0.73) 0 0 calc(var(--s) * -0.5);
    filter: drop-shadow(0 2px 1.5px rgb(8 26 18 / 0.5));
  }
  .offer,
  .ready {
    cursor: pointer;
  }
  .offer {
    touch-action: none;
  }
  .spot.ready,
  .indicator.ready {
    outline: 4px solid #ffe9b0;
    outline-offset: 1px;
  }
  .indicator.ready {
    border-radius: calc(var(--s) * 0.14);
  }

  .middle {
    display: flex;
    grid-area: middle;
    align-items: center;
    justify-content: center;
    gap: calc(var(--s) * 0.5);
    min-height: 0;
  }
  .pile {
    width: min(calc(var(--s) * 7.4), 100% - var(--s) * 1.8);
    min-height: 44px;
  }
  .pile svg {
    width: 100%;
    height: auto;
    overflow: visible;
    filter: drop-shadow(0 3px 2px rgb(8 26 18 / 0.5));
  }
  .pile.ready {
    touch-action: none;
  }
  .indicator {
    position: relative;
    flex: none;
    width: max(var(--s), 44px);
    height: calc(var(--s) * 1.46);
  }
  .last {
    rotate: 8deg;
    translate: 14% 16%;
  }

  .status {
    grid-area: status;
    padding: 0 8px;
    text-align: center;
  }
  .headline {
    min-height: 1.2em;
    font-size: clamp(21px, 4vh, 34px);
    font-weight: 800;
    font-stretch: 88%;
    line-height: 1.2;
  }
  .line {
    min-height: 1.3em;
    font-size: clamp(16px, 2.4vh, 20px);
    line-height: 1.3;
    text-wrap: balance;
  }

  .line strong {
    display: block;
  }

  /* ---- the own side ---- */
  .own {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding-bottom: calc(var(--t) * 0.16);
  }
  .tools,
  .calls {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 0 6px;
  }
  .own :global(.ui-button) {
    max-width: 124px;
    min-height: 44px;
    padding: 4px 10px;
    font-size: 17px;
  }
  .own .points {
    font-size: 19px;
    font-weight: 700;
  }
  ul {
    position: absolute;
    inset: 0;
  }
  li {
    position: absolute;
    top: 0;
    left: 0;
    width: var(--t);
    transition: translate 0.14s;
  }
  li button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    cursor: grab;
    touch-action: none;
  }
  li button:focus-visible {
    z-index: 2;
    outline-offset: -3px;
    border-radius: calc(var(--t) * 0.13);
  }
  li:focus-within {
    z-index: 2;
  }
  .picked {
    z-index: 3;
  }
  .picked button {
    translate: 0 calc(var(--t) * -0.2);
    filter: drop-shadow(0 7px 4px rgb(20 8 0 / 0.55));
  }
  .away {
    opacity: 0;
  }

  .hand,
  .flight {
    position: fixed;
    z-index: 20;
    width: var(--t);
    pointer-events: none;
    filter: drop-shadow(0 9px 6px rgb(8 26 18 / 0.5));
  }
  .hand {
    translate: -50% -50%;
  }
  .flight {
    position: absolute;
    top: calc(var(--s) * -0.73);
    left: calc(var(--s) * -0.5);
    width: var(--s);
    animation: fly 0.28s ease-in-out both;
  }
  @keyframes fly {
    from {
      translate: var(--from);
    }
    to {
      translate: var(--to);
    }
  }
  .lying.fresh {
    animation: land 0.26s ease-out;
  }
  @keyframes land {
    from {
      translate: var(--from);
    }
  }
  li.fresh button {
    animation: land 0.24s ease-out;
  }
  li.fresh {
    z-index: 4;
  }

  /* ---- held upright ---- */
  .upright .field {
    --strip: clamp(16px, min(5.6vw, 2.6dvh), 44px);
    grid-template:
      'far far far' auto
      'left middle right' minmax(0, 1fr)
      'status status status' auto / auto minmax(0, 1fr) auto;
    padding: 0 0 8px;
  }
  .upright .side {
    width: calc(var(--s) * 1.18 + var(--strip) + 14px);
  }
  .upright .person.left {
    padding: 0 2px 0 calc(var(--strip) + 8px);
  }
  .upright .person.right {
    padding: 0 calc(var(--strip) + 8px) 0 2px;
  }
  .upright .board.far {
    --long: 46vw;
    top: 12px;
  }
  .upright .person.far {
    flex-direction: column;
    align-items: center;
    gap: 0;
    margin-top: calc(18px + 46vw * 0.135);
  }
  .upright .board.left,
  .upright .board.right {
    top: 50%;
  }
  .upright .board.left {
    left: 4px;
  }
  .upright .board.right {
    right: 4px;
  }
  .upright .middle {
    flex-direction: column;
    gap: calc(var(--s) * 0.34);
  }
  .upright .pile {
    width: min(calc(var(--s) * 3.9), 100%);
  }
  .upright .status {
    min-height: 74px;
    padding: 10px 14px 0;
  }
  .upright .own {
    grid-template: 'tools calls' auto 'rack rack' auto / auto 1fr;
    gap: 10px 0;
    justify-items: center;
  }
  .upright .rack {
    grid-area: rack;
  }
  .upright .tools {
    flex-direction: row;
    grid-area: tools;
  }
  .upright .calls {
    flex-direction: row;
    grid-area: calls;
    justify-self: end;
  }
  .upright .own :global(.ui-button) {
    max-width: none;
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .headline {
      font-size: 20px;
    }
    .own :global(.ui-button) {
      max-width: 100%;
      padding: 4px;
      font-size: 15px;
    }
    .field {
      --strip: 22px;
      padding-bottom: 6px;
    }
    .board.left,
    .board.right {
      --long: 130px;
      top: 60%;
    }
    .tools,
    .calls {
      padding: 0 3px;
    }
    .own .points {
      font-size: 16px;
    }
    .side.left,
    .side.right {
      grid-row: 1 / -1;
      width: max(calc(var(--s) * 1.7), 88px);
      padding-top: 8px;
    }
    .side.left {
      margin-left: 14px;
    }
    .side .name {
      white-space: nowrap;
    }
  }
</style>
