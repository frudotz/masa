<script lang="ts">
  import {
    applyMove,
    formOf,
    openingMinimums,
    openingsFor,
    partnerOf,
    fine,
    okey101,
    okeyFace,
    playsAs,
    points,
    solve,
    type Meld,
    type Mode,
    type Move,
    type Okey101Action,
    type Okey101View,
    type Okey101ViewEvent,
    type Rack as Position,
  } from '@masa/game-okey-101';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog } from '@masa/ui/components';
  import { tick, untrack } from 'svelte';
  import { innerHeight, innerWidth } from 'svelte/reactivity/window';
  import { pileArt, rackSide, shelf } from '../../art/okey';
  import OkeyRack from '../../art/OkeyRack.svelte';
  import OkeyRackBack from '../../art/OkeyRackBack.svelte';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { faceOfTile, tileName } from '../okey/names';
  import {
    belongs,
    beside,
    fit,
    follow,
    forget,
    keep,
    key101,
    put,
    quarters,
    recall,
    sortOut,
    step,
    together,
    type Rack,
  } from '../okey/rack';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import { laid, spread, type Lying } from './cloth';
  import HandResult from './HandResult.svelte';
  import Laid from './Laid.svelte';
  import { briefName, setName, signed } from './names';
  import { fits, readRack, type Fit } from './read';
  import Sheet from './Sheet.svelte';
  import { plan, type Box } from './space';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<Okey101View, Okey101Action, Okey101ViewEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const space = $derived(
    plan(innerWidth.current ?? 1280, innerHeight.current ?? 800),
  );
  const { units, shelves } = $derived(space);
  const boxed = ({ x, y, w, h }: Box) =>
    `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;

  /* ---- the own rack ---- */

  let root: HTMLElement | undefined;
  let stage = $state.raw(untrack(() => view));
  let rack = $state.raw<Rack>([]);
  /** Thrown, but not confirmed yet. */
  let gone = $state<number | null>(null);
  /** Where a tile that was dragged from the pile or the corner shall stand. */
  let wish: { row: number; x: number } | null = null;

  const byNumber = (tiles: readonly number[]) =>
    tiles.toSorted((a, b) => (a % 52) - (b % 52));
  /** Brings the rack in line with the hand and remembers it on this device. */
  function hold(hand: readonly number[]): void {
    gone = null;
    if (hand.length === 0) {
      rack = [];
      return;
    }
    const old = belongs(rack, hand)
      ? rack
      : (recall(hand, key101) ?? sortOut([], [byNumber(hand)], units, shelves));
    const fresh = hand.filter((tile) => !old.some(([id]) => id === tile));
    let next = follow(old, hand, units, shelves);
    if (wish && fresh.length === 1)
      next = put(fit(next, units, shelves), fresh[0]!, wish.row, wish.x, units);
    wish = null;
    arrange(next);
  }
  function arrange(next: Rack): void {
    if (next === rack) return;
    rack = next;
    keep(next, key101);
  }
  const shown = $derived(
    fit(rack, units, shelves).filter(([tile]) => tile !== gone),
  );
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
  /** Why something was not done, until the next thing happens. */
  let problem = $state('');
  let picked = $state<number | null>(null);
  /** A tile whose throw costs a fine and waits for a yes. */
  let asking = $state<number | null>(null);
  let sending = $state(false);
  let sheet = $state(false);
  /** The hand has ended and the table is still to be seen. */
  let closing = $state(false);
  let count = 0;
  let flight = $state.raw<{
    key: number;
    tile: number | null;
    from: string;
    to: string;
  } | null>(null);
  /** The last tile in a corner or on the rack came from there. */
  let landed = $state.raw<{ tile: number; from: string } | null>(null);
  let fresh = $state.raw<readonly number[]>([]);
  /**
   * The tile from the left with everything done since it was lifted. Nothing of it is sent before
   * the tile lies in a set, so that all of it can be taken back.
   */
  let held = $state.raw<{
    readonly tile: number;
    readonly moves: readonly Move[];
    readonly now: Position;
  } | null>(null);

  const before = (owner: number) => (owner + 3) % 4;
  const me = $derived(seat ?? 0);
  const paired = $derived(formOf(view.table) === 'pairs');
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
  /** The sets that this event has laid or changed. */
  const changed = (old: Okey101View, now: Okey101View) =>
    now.table.rows.flatMap((row, i) =>
      row.tiles.join() === old.table.rows[i]?.tiles.join() ? [] : i,
    );
  /** What a move on the cloth is called. */
  function told(
    { action, actor }: Okey101ViewEvent,
    old: Okey101View,
    now: Okey101View,
  ): string {
    const player = names[actor]!;
    const okey = okeyFace(now.table.indicator);
    if (!old.table.modes[actor] && now.table.modes[actor]) {
      const own = now.table.rows.slice(old.table.rows.length);
      return now.table.modes[actor] === 'pairs'
        ? t('okey101DidOpenPairs', { player, count: own.length })
        : t('okey101DidOpen', {
            player,
            points: own.reduce((sum, row) => sum + points(row), 0),
          });
    }
    const last = action.type === 'take' ? action.moves.at(-1)! : action;
    if (last.type === 'swap') return t('okey101DidSwap', { player });
    if (last.type === 'add')
      return t('okey101DidAdd', { player, tile: tileName(t, last.tile, okey) });
    return t('okey101DidLay', { player });
  }

  async function animate({
    event,
    before: old,
    after,
  }: {
    event: Okey101ViewEvent;
    before: Okey101View;
    after: Okey101View;
  }): Promise<void> {
    const { action, actor } = event;
    const player = names[actor]!;
    const okey = okeyFace(after.table.indicator);
    const own = actor === seat && old.hand.length > 0;
    landed = null;
    fresh = [];
    problem = '';
    asking = null;
    if (action.type === 'draw') {
      note = t('okeyDrew', { player });
      if (!own) {
        await carry(null, '[data-pile]', placeOf(actor));
        stage = after;
        playSound('step');
        return pause(140);
      }
      const start = middleOf('[data-pile]');
      const dropped = wish !== null;
      stage = after;
      hold(after.hand);
      playSound('step', 0.1);
      await tick();
      const drawn = after.hand.find((tile) => !old.hand.includes(tile))!;
      const end = middleOf(`[data-tile="${drawn}"]`);
      if (start && end && !dropped && !$preferences.reducedMotion) {
        landed = {
          tile: drawn,
          from: `${start.x - end.x}px ${start.y - end.y}px`,
        };
        await pause(250);
      }
      return;
    }
    if (action.type === 'discard') {
      const from = own
        ? root?.querySelector(`[data-tile="${action.tile}"]`) &&
          way(`[data-tile="${action.tile}"]`, corner(actor))
        : way(placeOf(actor), corner(actor));
      const tile = tileName(t, action.tile, okey);
      const fined = after.table.fines[actor]! > old.table.fines[actor]!;
      note = t(fined ? 'okey101DidFine' : 'okeyThrew', { player, tile });
      picked = null;
      closing = after.table.phase === 'over';
      stage = after;
      if (from) landed = { tile: action.tile, from };
      if (own) hold(after.hand);
      playSound(fined ? 'knuckles' : 'piece', from ? 0.2 : 0);
      if (closing) return finish(after);
      return pause(own ? 200 : fined ? 1300 : 420);
    }
    if (action.type === 'deal') {
      note = t('okeyDealt', { hand: after.table.hand });
      for (let i = 0; i < 4; i++) playSound('deal', i * 0.07);
      held = null;
      stage = after;
      rack = [];
      hold(after.hand);
      return pause(400);
    }
    if (action.type === 'resign') {
      note = t('okeyResigned', { player });
      held = null;
      stage = after;
      return pause(500);
    }
    // Something is laid on the cloth.
    note = told(event, old, after);
    if (action.type === 'take' && !own) {
      const tile = old.table.discards[before(actor)]!.at(-1)!;
      await carry(tile, corner(before(actor)), placeOf(actor));
    }
    closing = after.table.phase === 'over';
    if (!own || !held) fresh = changed(old, after);
    held = null;
    picked = null;
    stage = after;
    if (own) hold(after.hand);
    const melds = after.table.rows.length - old.table.rows.length;
    for (let i = 0; i < Math.max(1, Math.min(melds, 5)); i++)
      playSound('piece', i * 0.09);
    if (closing) return finish(after);
    return pause(own ? 200 : melds > 0 ? 1500 : 800);
  }
  /** The last table stays in sight before the points are written down. */
  async function finish(after: Okey101View): Promise<void> {
    const { result, end } = after.table;
    if (result && result.winner !== null) {
      playSound('knuckles', 0.3);
      note = t('okeyWonHand', { player: names[result.winner]! });
    }
    await pause(1900);
    closing = false;
    if (end) await pause(4000);
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<Okey101View, Okey101ViewEvent>(view, events, {
    reduce: (now, event) => okey101.reduceView(now, event, 0),
    animate,
    reset(now) {
      stage = now;
      picked = null;
      asking = null;
      held = null;
      drag = null;
      landed = null;
      closing = false;
      hold(now.hand);
    },
    onshown,
  });
  // svelte-ignore state_referenced_locally
  hold(view.hand);
  $effect(() => play.sync(view, events));
  $effect(() => {
    if (stage.table.end)
      forget(
        untrack(() => rack.map(([tile]) => tile)),
        key101,
      );
  });

  /* ---- what can be done ---- */

  const wild = $derived(okeyFace(stage.table.indicator));
  /** The table with what has been tried out since a tile was lifted from the left. */
  const table = $derived.by(() => {
    if (!held) return stage.table;
    const from = before(me);
    const { rows, mode } = held.now;
    const { discards, modes } = stage.table;
    return {
      ...stage.table,
      rows,
      modes: modes.with(me, mode),
      discards: discards.with(from, discards[from]!.slice(0, -1)),
    };
  });
  const over = $derived(
    table.phase === 'over' && table.result !== null && !closing,
  );
  const mine = $derived(
    seat !== null && table.phase !== 'over' && table.turn === seat,
  );
  const free = $derived(
    mine && !play.moving && !busy && !sending && stage.hand.length > 0,
  );
  const drawing = $derived(free && table.phase === 'draw' && !held);
  const throwing = $derived(free && table.phase === 'discard');
  const canDraw = $derived(drawing && table.stock > 0);
  const offered = $derived(stage.table.discards[before(me)]!.at(-1) ?? null);
  const canTake = $derived(drawing && offered !== null);
  /** Rack and sets as the rules see them now. Null while nothing can be laid. */
  const now = $derived.by((): Position | null => {
    if (held) return free ? held.now : null;
    return throwing
      ? {
          rows: table.rows,
          hand: stage.hand,
          mode: table.modes[me]!,
          mustDiscard: table.mustDiscard,
          openings: openingMinimums({ openings: openingsFor(table, me) }),
        }
      : null;
  });
  const mode = $derived<Mode | null>(table.modes[me]!);
  const reading = $derived(
    readRack(together(fit(rack, units, shelves), units, shelves), wild),
  );

  type Layout = { readonly kind: Mode; readonly melds: readonly Meld[] };
  const canLay = (melds: readonly Meld[]) =>
    now !== null &&
    melds.length > 0 &&
    applyMove(now, { type: 'lay', melds }, me, wild) !== null;
  /** What lies ready on the rack. */
  const ready = $derived(
    (
      [
        { kind: 'sets', melds: reading.sets },
        { kind: 'pairs', melds: reading.pairs },
      ] satisfies Layout[]
    ).filter(({ melds }) => canLay(melds)),
  );
  /** Rack and sets with the tile from the left in hand. */
  const lifted = (tile: number): Position => ({
    rows: stage.table.rows,
    hand: [...stage.hand, tile],
    mode: stage.table.modes[me]!,
    mustDiscard: false,
    openings: openingMinimums({ openings: openingsFor(stage.table, me) }),
  });
  const target = $derived(asking ?? picked);
  const hands = (tile: number | null) =>
    now && tile !== null ? fits(now, tile, wild) : [];
  let drag = $state.raw<Drag | null>(null);
  const lifting = $derived(drag?.moved ? drag : null);
  const places = $derived(
    lifting?.from === 'rack'
      ? hands(lifting.tile)
      : lifting?.from === 'left' && offered !== null
        ? fits(lifted(offered), offered, wild)
        : hands(target),
  );

  async function send(action: Okey101Action): Promise<boolean> {
    if (sending) return false;
    sending = true;
    problem = '';
    asking = null;
    const { ok } = await act(action);
    sending = false;
    if (!ok) {
      gone = null;
      wish = null;
    }
    return ok;
  }
  const draw = () => canDraw && void send({ type: 'draw' });

  /* The tile from the left: lifted, tried out, put back or used. */
  function lift(stand?: { row: number; x: number }): void {
    if (!canTake) return;
    const tile = offered!;
    held = { tile, moves: [], now: lifted(tile) };
    problem = '';
    let next = follow(rack, held.now.hand, units, shelves);
    if (stand)
      next = put(fit(next, units, shelves), tile, stand.row, stand.x, units);
    rack = next;
    picked = stage.table.modes[me] ? tile : null;
    playSound('step');
  }
  function putBack(): void {
    if (!held || sending) return;
    held = null;
    picked = null;
    problem = '';
    rack = follow(rack, stage.hand, units, shelves);
    playSound('piece');
  }
  async function perform(move: Move): Promise<void> {
    if (!now) return;
    picked = null;
    if (!held) return void (await send(move));
    const next = applyMove(held.now, move, me, wild);
    if (!next) return;
    const old = held;
    held = { ...held, moves: [...held.moves, move], now: next };
    rack = follow(rack, next.hand, units, shelves);
    playSound('piece');
    if (next.hand.includes(held.tile)) return;
    if (!(await send({ type: 'take', moves: held.moves }))) {
      held = old;
      rack = follow(rack, old.now.hand, units, shelves);
    }
  }

  function layDown(kind: Mode): void {
    const melds = kind === 'sets' ? reading.sets : reading.pairs;
    if (canLay(melds)) return void perform({ type: 'lay', melds });
    const used = melds.reduce((sum, { tiles }) => sum + tiles.length, 0);
    const minimum = openingMinimums({ openings: openingsFor(table, me) });
    problem =
      used > 0 && used === now?.hand.length
        ? t('okey101KeepOne')
        : kind === 'pairs' && melds.length < minimum.pairs
          ? t('okey101ShortPairs', { count: minimum.pairs - melds.length })
          : t('okey101Short', {
              count: Math.max(0, minimum.sets - reading.total),
            });
  }

  /** A throw that costs points is asked about first. */
  function throwTile(tile: number, sure = false, dropped = false): void {
    if (!throwing) return;
    if (!sure && stage.hand.length > 1 && fine(table.rows, tile, wild) > 0) {
      asking = tile;
      picked = tile;
      // The question is an answer to what this person just did, so the focus follows.
      void tick().then(() =>
        root
          ?.querySelector<HTMLElement>('[data-testid="okey-101-keep"]')
          ?.focus({ preventScroll: true }),
      );
      return;
    }
    picked = null;
    if (dropped) gone = tile;
    void send({ type: 'discard', tile });
  }
  function sort(kind: Mode): void {
    const hand = held?.now.hand ?? stage.hand;
    // On turn one tile has to be left to throw, and the one from the left has to be used.
    const { melds, rest } = solve(
      hand,
      wild,
      kind,
      mine,
      held?.tile,
      (held?.now.mode ?? mode) ? undefined : openingsFor(table, me)?.sets,
    );
    // What is left over lies by colour.
    const heaps: Record<number, number[]> = {};
    for (const tile of byNumber(rest)) {
      const face = playsAs(tile, wild);
      const colour = face === null ? 4 : Math.floor(face / 13);
      (heaps[colour] ??= []).push(tile);
    }
    const next = sortOut(
      melds.map(({ tiles }) => tiles),
      Object.values(heaps),
      units,
      shelves,
    );
    if (held) rack = next;
    else arrange(next);
    picked = null;
    asking = null;
    problem = '';
    playSound('deal');
  }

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
  let dragged = false;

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
    if (!drag.moved) {
      picked = null;
      asking = null;
    }
    drag = { ...drag, at, moved: true };
  }
  /** How far a point lies outside of something, 0 on it. */
  const apart = (target: Element | null | undefined, x: number, y: number) => {
    const box = target?.getBoundingClientRect();
    if (!box) return Infinity;
    return Math.hypot(
      Math.max(box.left - x, 0, x - box.right),
      Math.max(box.top - y, 0, y - box.bottom),
    );
  };
  const near = (selector: string, x: number, y: number, slack: number) =>
    apart(root?.querySelector(selector), x, y) < slack;
  /** The place for the lifted tile that is nearest to a point, within a fingertip. */
  function placeAt(x: number, y: number): Fit | null {
    const all = [...(root?.querySelectorAll('[data-fit]') ?? [])]
      .map((item) => ({
        fit: places[Number(item.getAttribute('data-fit'))],
        far: apart(item, x, y),
      }))
      .filter(({ far }) => far < 26);
    return all.sort((a, b) => a.far - b.far)[0]?.fit ?? null;
  }
  /** Shelf and left edge, in quarters, of a tile with its middle there. */
  function standAt(x: number, y: number): { row: number; x: number } {
    const box = root!.querySelector('[data-rack]')!.getBoundingClientRect();
    const row = Math.floor(((y - box.top) / box.height) * shelves);
    return {
      row: Math.min(Math.max(row, 0), shelves - 1),
      x:
        ((x - box.left) / space.tile - rackSide(units)) * quarters -
        quarters / 2,
    };
  }
  function onpointerup(event: PointerEvent): void {
    if (event.pointerId !== drag?.id) return;
    const { tile, from, at, grip, moved } = drag;
    if (!moved || event.type !== 'pointerup') {
      dragged = moved;
      drag = null;
      return;
    }
    dragged = true;
    const [px, py] = at;
    const [x, y] = [px + grip[0], py + grip[1]];
    const place = placeAt(x, y) ?? placeAt(px, py);
    drag = null;
    const onRack = near('[data-rack]', x, y, 20);
    if (from === 'pile') {
      if (!onRack) return;
      wish = standAt(x, y);
      draw();
    } else if (from === 'left') {
      if (place) {
        lift();
        void perform(place.move);
      } else if (onRack) lift(standAt(x, y));
    } else if (tile !== null) {
      if (place) void perform(place.move);
      else if (near(corner(me), x, y, 10) || near(corner(me), px, py, 4))
        throwTile(tile, false, true);
      else if (held?.tile === tile && near(corner(before(me)), x, y, 10))
        putBack();
      else if (onRack) {
        const stand = standAt(x, y);
        const next = put(
          fit(rack, units, shelves),
          tile,
          stand.row,
          stand.x,
          units,
        );
        if (held) rack = next;
        else arrange(next);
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
  /** Places a tile anew. While one is lifted from the left the order is not kept. */
  function rearrange(next: Rack): void {
    if (held) rack = next;
    else arrange(next);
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
    asking = null;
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
    rearrange(beside(fit(rack, units, shelves), moving, tile, side, units));
    playSound('step');
  }
  function pressRack(event: MouseEvent): void {
    if (dragged) {
      dragged = false;
      return;
    }
    if (picked === null) return;
    const stand = standAt(event.clientX, event.clientY);
    rearrange(
      put(fit(rack, units, shelves), picked, stand.row, stand.x, units),
    );
    picked = null;
    asking = null;
    playSound('step');
  }
  /** Small sets are easy to miss: a press beside one counts for the nearest that fits. */
  function pressCloth(event: MouseEvent): void {
    if (dragged) {
      dragged = false;
      return;
    }
    const place = placeAt(event.clientX, event.clientY);
    if (place) void perform(place.move);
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
    const down = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (by === undefined && down === undefined) return;
    event.preventDefault();
    const own = shown.find(([id]) => id === tile)!;
    const row = own[1] + (down ?? 0);
    if (row < 0 || row >= shelves) return;
    if (picked === tile) {
      const old = fit(rack, units, shelves);
      rearrange(
        by !== undefined
          ? step(old, tile, by as 1 | -1, units)
          : put(old, tile, row, own[2], units),
      );
      focusTile(tile);
      return;
    }
    if (by !== undefined) {
      const next = inOrder[inOrder.indexOf(own) + by];
      if (next) focusTile(next[0]);
      return;
    }
    const others = inOrder.filter((item) => item[1] === row);
    if (others.length === 0) return;
    focusTile(
      others.reduce((a, b) =>
        Math.abs(b[2] - own[2]) < Math.abs(a[2] - own[2]) ? b : a,
      )[0],
    );
  }
  function onescape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || sheet) return;
    if (asking === null && picked === null && !drag) putBack();
    picked = null;
    asking = null;
    drag = null;
  }

  $effect(() => {
    const goal =
      asking !== null
        ? null
        : throwing || held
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
    return t('okey101Shelf', {
      shelf: row + 1,
      place: inRow.findIndex(([id]) => id === tile) + 1,
    });
  };
  const headline = $derived(
    closing
      ? note
      : over || table.end
        ? ''
        : mine && !shared
          ? t('turnYou')
          : t('turnOf', { player: names[table.turn]! }),
  );
  const line = $derived.by(() => {
    if (closing) return '';
    if (problem) return problem;
    if (asking !== null)
      return playsAs(asking, wild) === null
        ? t('okey101FineOkey')
        : t('okey101FineRow', { tile: name(asking) });
    if (held && !sending) {
      const tile = name(held.tile);
      if (held.moves.length) return t('okey101HeldStill', { tile });
      return t(mode ? 'okey101HeldOpen' : 'okey101HeldClosed', { tile });
    }
    if (!free) return note;
    if (drawing) return t(canTake ? 'okey101DrawOrTake' : 'okeyDraw');
    if (picked !== null)
      return t(places.length ? 'okey101Fits' : 'okey101Where');
    if (stage.hand.length === 1) return t('okey101Last');
    if (table.mustDiscard)
      return t(table.turns === 0 ? 'okey101First' : 'okey101Must');
    return t(mode ? 'okey101Opened' : 'okey101Closed');
  });
  /* The way round is that of the coffee house: the next player sits to the right. */
  /** What the next opening of the own seat needs, where it rises. */
  const bar = $derived(openingsFor(table, me));
  const sum = (a: number) => table.scores[a]! + table.scores[partnerOf(a)]!;
  const rivals = $derived(
    (['right', 'far', 'left'] as const).map((side, i) => ({
      side,
      owner: (me + i + 1) % 4,
    })),
  );
  const pile = $derived(pileArt(table.stock, 4, 4));
  const cloth = $derived({
    width: space.cloth.w,
    height: space.cloth.h,
    wide: space.kind !== 'tall',
    core: space.core,
    head: space.head,
    largest: space.largest,
  });
  const lying = $derived(
    spread(
      table.rows.map(({ tiles, owner }): Lying => [
        tiles.length,
        (owner - me + 4) % 4,
      ]),
      cloth,
    ),
  );
  /** Where a mark is drawn, and the part of the set that can be pressed for it. */
  const marks = $derived(
    places.map((item) => {
      const row = table.rows[item.row]!;
      const { x, y } = lying.spots[item.row]!;
      const size = lying.tile;
      const long = row.tiles.length * size;
      const both = places.some(
        (other) => other !== item && other.row === item.row,
      );
      const half = both ? long / 2 : long;
      const key: MessageKey =
        item.move.type === 'swap'
          ? 'okey101Swap'
          : !both
            ? 'okey101Add'
            : item.at === 'start'
              ? 'okey101AddStart'
              : 'okey101AddEnd';
      return {
        item,
        label: t(key, {
          tile: name(lifting?.tile ?? target ?? 0),
          set: setName(t, row, wild),
        }),
        x: item.at === 'end' ? x + long - half : x,
        y,
        w: half,
        h: laid.height * size,
        // The okey itself, or the edge where the tile will lie.
        mark:
          typeof item.at === 'number'
            ? {
                left: item.at * size,
                width: size,
              }
            : null,
      };
    }),
  );
  const indicator = $derived(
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
  {const isLeft = $derived(owner === before(me))}
  {const takes = $derived(isLeft && canTake)}
  {const returns = $derived(isLeft && held !== null && !sending)}
  {const throws = $derived(owner === me && throwing && picked !== null)}
  {const under = $derived(
    lifting?.from === 'left' && isLeft ? thrown.slice(0, -1) : thrown,
  )}
  {const lies = $derived(
    top === null
      ? t('okeySpotEmpty', { player: names[owner]! })
      : t('okeySpot', { player: names[owner]!, tile: name(top) }),
  )}
  {const label = $derived(
    returns
      ? `${t('okey101ReturnTile', { tile: name(held!.tile) })}. ${lies}`
      : throws
        ? `${t('okeyThrow', { tile: name(picked!) })}. ${lies}`
        : takes
          ? t('okeyTake', { tile: name(top!) })
          : lies,
  )}
  {const presses = $derived(owner === me || isLeft)}
  {const side = $derived((owner - me + 4) % 4)}
  <svelte:element
    this={presses ? 'button' : 'div'}
    type={presses ? 'button' : undefined}
    role={presses ? undefined : 'img'}
    class={[
      'spot',
      {
        ready:
          returns ||
          throws ||
          (throwing && lifting?.from === 'rack' && owner === me),
        offer: takes,
      },
    ]}
    style={boxed(space.corners[side as 0 | 1 | 2 | 3])}
    style:--s="{side === 1 || side === 2 ? space.away : space.near}px"
    aria-label={label}
    aria-disabled={presses ? !(takes || throws || returns) : undefined}
    data-corner={owner}
    data-own={owner === me ? '' : undefined}
    data-next={takes && !canDraw ? '' : undefined}
    data-testid="okey-101-corner-{owner}"
    onpointerdown={(event: PointerEvent & { currentTarget: HTMLElement }) =>
      takes && grab(event, 'left', top)}
    onclick={click(() => {
      if (throws) throwTile(picked!);
      else if (takes) lift();
      else if (returns) putBack();
    })}
  >
    {#each under.slice(-2) as tile, i (tile)}
      <span
        class={['lying', { fresh: landed?.tile === tile }]}
        aria-hidden="true"
        style:rotate="{((tile * 7) % 9) - 4}deg"
        style:--from={landed?.tile === tile ? landed.from : undefined}
        data-thrown={i === under.slice(-2).length - 1 ? tile : undefined}
      >
        <!-- Of the lower tile only an edge is seen, so its number is neither drawn nor read. -->
        <OkeyTile
          face={i === under.slice(-2).length - 1 ? faceOfTile(tile) : null}
          wild={tile % 52 === wild}
        />
      </span>
    {/each}
  </svelte:element>
{/snippet}

{#snippet person(owner: number, side: string, long: number)}
  <div
    class={['person', side, { turn: mine ? false : table.turn === owner }]}
    aria-current={table.turn === owner && !table.end ? 'true' : undefined}
    data-place={space.sides && side !== 'far' ? undefined : owner}
    data-testid="okey-101-rival-{owner}"
  >
    <span class="name">{briefName(names[owner]!, long)}</span>
    {#if paired && seat !== null && owner === partnerOf(me)}
      <span class="mate" data-testid="okey-101-partner">
        {t('okey101Partner')}
      </span>
    {/if}
    <span>
      {table.sizes[owner] === 1
        ? t('okey101OneTile')
        : t('okeyTiles', { count: table.sizes[owner]! })}
    </span>
    <span class="score">
      <span class="sr-only">{t('okey101SheetTotal')}</span>
      {signed(table.scores[owner]!)}
    </span>
    {#if table.fines[owner]}
      <span class="fine">
        {t('okey101FineShort', { count: table.fines[owner]! })}
      </span>
    {/if}
  </div>
{/snippet}

<div
  bind:this={root}
  data-testid="okey-101-table"
  data-ask={held && free
    ? 'use'
    : drawing
      ? 'draw'
      : throwing
        ? 'discard'
        : over && !play.moving && !busy
          ? 'deal'
          : null}
  data-mode={mode}
  data-opening-sets={bar?.sets}
  data-opening-pairs={bar?.pairs}
  class={['yuzbir', space.kind, { held: lifting !== null, rising: !!bar }]}
  style:--t="{space.tile}px"
  style:--s="{space.near}px"
>
  {#if over}
    <HandResult
      {table}
      {names}
      {me}
      busy={busy || play.moving || sending}
      ondeal={() => send({ type: 'deal' })}
    />
  {:else}
    {#if space.far}
      <span
        class="board"
        style={boxed(space.far)}
        style:--long="{space.far.w}px"
        data-place={(me + 2) % 4}
      >
        <OkeyRackBack count={table.sizes[(me + 2) % 4]!} />
      </span>
    {/if}
    {#if space.sides}
      {#each [3, 1] as by, i (by)}
        {const box = $derived(space.sides[i as 0 | 1])}
        <span
          class="board"
          style={boxed(box)}
          style:--long="{box.h}px"
          style:--turn="{i === 0 ? -90 : 90}deg"
          data-place={(me + by) % 4}
        >
          <OkeyRackBack count={table.sizes[(me + by) % 4]!} upright />
        </span>
      {/each}
    {/if}
    <div class="top" style={boxed(space.name)}>
      {@render person((me + 2) % 4, 'far', 12)}
    </div>
    {@render spot((me + 1) % 4)}
    {@render spot((me + 2) % 4)}
    {@render spot(before(me))}

    <button
      type="button"
      class={['pile', { ready: canDraw }]}
      style={boxed(space.pile)}
      aria-label={t(canDraw ? 'okeyPile' : 'okeyPileIdle', {
        count: table.stock,
      })}
      aria-disabled={!canDraw}
      data-pile
      data-stock={table.stock}
      data-next={canDraw ? '' : undefined}
      data-testid="okey-101-pile"
      onpointerdown={(event) => canDraw && grab(event, 'pile', null)}
      onclick={click(draw)}
    >
      <svg viewBox="0 0 {pile.width} {pile.height}" aria-hidden="true">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
        {@html pile.art}
      </svg>
    </button>
    <div
      class="indicator"
      style={boxed(space.indicator)}
      role="img"
      aria-label={indicator}
      data-indicator={table.indicator}
      data-testid="okey-101-indicator"
    >
      <OkeyTile face={faceOfTile(table.indicator)} />
    </div>

    <!-- The sets are pressed through the marks below; a press beside one only finds the nearest. -->
    <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
    <div
      class="cloth"
      style={boxed(space.cloth)}
      data-testid="okey-101-cloth"
      onclick={pressCloth}
    >
      {#each rivals as { side, owner } (side)}
        {#if side !== 'far'}
          {const head = $derived(lying.heads[side])}
          <div
            class="head"
            style:left="{head.x}px"
            style:top="{head.y}px"
            style:width="{head.width}px"
          >
            {@render person(owner, side, space.kind === 'wide' ? 14 : 9)}
          </div>
        {/if}
      {/each}
      <Laid {table} {names} {me} {cloth} {fresh} />
    </div>

    <div
      class={['status', { asked: asking !== null || (held && !sending) }]}
      style={boxed(space.status)}
    >
      <div class="words">
        <p class="headline" data-testid="turn">{headline}</p>
        <p class="line" data-testid="okey-101-line">{line}</p>
        {#if bar && !problem && asking === null && !held}
          <p class="line" data-testid="okey-101-opening-minimums">
            {t('okey101OpeningMinimums', bar)}
          </p>
        {/if}
      </div>
      {#if asking !== null}
        <Button
          testId="okey-101-anyway"
          onclick={() => throwTile(asking!, true)}
        >
          {t('okey101Anyway')}
        </Button>
        <Button
          testId="okey-101-keep"
          onclick={() => {
            asking = null;
            picked = null;
          }}
        >
          {t('okey101Keep')}
        </Button>
      {:else if held && !sending}
        <Button testId="okey-101-return" onclick={putBack}>
          {t('okey101Return')}
        </Button>
      {/if}
      <p class="sr-only" aria-live="polite">
        {free && !problem && asking === null ? note : ''}
        {headline}
        {line}
      </p>
    </div>

    <!-- The tiles are the buttons; a press beside them only names a place. -->
    <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
    <div
      class="rack"
      style={boxed(space.rack)}
      data-rack
      data-testid="okey-101-rack"
      onclick={pressRack}
    >
      <OkeyRack {units} {shelves} detail={space.kind === 'tall' ? 780 : 1300}>
        <ul aria-label={t('okeyRack')} aria-describedby="okey-101-rack-help">
          {#each inOrder as [tile, row, x] (tile)}
            {const at = $derived(spotOf(row, x))}
            <li
              class={{
                picked: picked === tile,
                away: lifting?.tile === tile,
                fresh: landed?.tile === tile,
                borrowed: held?.tile === tile,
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
                data-testid="okey-101-tile"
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
    <p class="sr-only" id="okey-101-rack-help">{t('okey101RackHelp')}</p>

    <div class="marks" style={boxed(space.cloth)}>
      {#each marks as { item, label, x, y, w, h, mark }, i (`${item.row} ${item.at}`)}
        <button
          type="button"
          class={['mark', typeof item.at === 'number' ? 'swap' : item.at]}
          style:left="{x}px"
          style:top="{y}px"
          style:width="{w}px"
          style:height="{h}px"
          style:--mark="{lying.tile}px"
          style:--at="{mark?.left ?? 0}px"
          aria-label={label}
          data-fit={i}
          data-row-fit={item.row}
          data-face={item.move.type === 'add' ? item.move.face : undefined}
          data-testid="okey-101-fit"
          onclick={click(() => void perform(item.move))}
        ></button>
      {/each}
    </div>
    {@render spot(me)}

    <div class="tools" style={boxed(space.tools)}>
      <Button testId="okey-101-sort-sets" onclick={() => sort('sets')}>
        {t('okeySortRuns')}
      </Button>
      <Button testId="okey-101-sort-pairs" onclick={() => sort('pairs')}>
        {t('okeySortPairs')}
      </Button>
    </div>
    <div class="calls" style={boxed(space.calls)}>
      {#if mode === null}
        <span class="count" data-testid="okey-101-count">
          {t('okey101Count', { count: reading.total })}
          {#if reading.pairs.length > 2}
            <span class="pairs">
              {t('okey101PairCount', { count: reading.pairs.length })}
            </span>
          {/if}
        </span>
      {/if}
      {#each ready as { kind } (kind)}
        <Button
          variant={mode === null && kind === ready[0]!.kind ? 'main' : 'plain'}
          testId="okey-101-lay-{kind}"
          onclick={() => layDown(kind)}
        >
          {mode === null
            ? t(kind === 'sets' ? 'okey101Open' : 'okey101OpenPairs')
            : t(kind === 'sets' ? 'okey101Lay' : 'okey101LayPairs')}
        </Button>
      {:else}
        {#if mode === null && now && !now.mustDiscard}
          <Button
            testId="okey-101-open"
            onclick={() =>
              layDown(
                reading.pairs.length > 3 && reading.total < 60
                  ? 'pairs'
                  : 'sets',
              )}
          >
            {t('okey101Open')}
          </Button>
        {/if}
      {/each}
    </div>
    <button
      type="button"
      class="slip"
      style={boxed(space.slip)}
      data-testid="okey-101-slip"
      onclick={() => (sheet = true)}
    >
      <span class="sr-only">{t('okey101SheetOpen')}</span>
      {#if paired}
        <span class="side">
          <small>{t('okey101OurTotal')}</small>
          <span data-testid="okey-101-ours">{signed(sum(me))}</span>
        </span>
        <span class="side">
          <small>{t('okey101TheirTotal')}</small>
          <span data-testid="okey-101-theirs">{signed(sum((me + 1) % 4))}</span>
        </span>
      {:else}
        <span>{signed(table.scores[me]!)}</span>
      {/if}
      {#if table.fines[me]}
        <span class="sr-only">{t('okey101SheetFine')}</span>
        <span class="red">+{table.fines[me]}</span>
      {/if}
    </button>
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

<Dialog
  open={sheet}
  title={t('okey101Sheet')}
  closeLabel={t('actionClose')}
  testId="okey-101-sheet-dialog"
  onclose={() => (sheet = false)}
>
  <Sheet table={stage.table} {names} {me} />
</Dialog>

<style>
  .yuzbir {
    position: relative;
    height: 100dvh;
    overflow: clip;
  }
  .held {
    cursor: grabbing;
  }
  .yuzbir > :global(*) {
    position: absolute;
  }
  .yuzbir > :global(.over) {
    position: static;
  }

  /* ---- people ---- */
  .top {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .person {
    display: flex;
    align-items: baseline;
    gap: 0 9px;
    font-size: 15px;
    line-height: 20px;
    white-space: nowrap;
  }
  .wide .person {
    gap: 0 14px;
    font-size: 18px;
    line-height: 26px;
  }
  .tall .person.far {
    flex-wrap: wrap;
    justify-content: center;
  }
  .tall .person.far .name {
    width: 100%;
    text-align: center;
  }
  .name {
    font-size: 1.12em;
    font-weight: 700;
  }
  .turn .name {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 3px;
  }
  .score {
    font-weight: 700;
  }
  .mate {
    padding: 0 5px;
    border-radius: 4px;
    background: #ffe9b0;
    color: #123c30;
    font-weight: 700;
  }
  .side {
    display: flex;
    align-items: baseline;
    gap: 4px;
    line-height: 1.1;
  }
  .side small {
    font-size: 0.65em;
  }
  /* A narrow slip: the label stands over its number. */
  :not(.wide) > .slip .side {
    flex-direction: column;
    align-items: center;
    gap: 0;
    font-size: 14px;
    line-height: 0.95;
  }
  :not(.wide) > .slip .side small {
    font-size: 10px;
  }
  .fine {
    padding: 0 5px;
    background: #fdfdfb;
    color: #b3261c;
    font: 1.1em / 1.1 var(--hand);
  }

  /* ---- things on the table ---- */
  .spot,
  .pile,
  .mark {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
  }
  .spot {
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
  .offer,
  .pile.ready {
    touch-action: none;
  }
  .spot.ready {
    outline: 4px solid #ffe9b0;
    outline-offset: 1px;
  }
  /* On a wide table they lie in the middle of the cloth. */
  .pile,
  .indicator {
    z-index: 1;
  }
  .pile svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    filter: drop-shadow(0 3px 2px rgb(8 26 18 / 0.5));
  }
  .indicator {
    filter: drop-shadow(0 2px 1.5px rgb(8 26 18 / 0.5));
  }
  .head {
    position: absolute;
  }
  .person.right {
    justify-content: flex-end;
  }
  .marks {
    pointer-events: none;
  }
  .mark {
    position: absolute;
    border-radius: 4px;
    outline: 3px solid #ffe9b0;
    outline-offset: 1px;
    cursor: pointer;
    pointer-events: auto;
  }
  .mark.start::before,
  .mark.end::before {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 9px;
    background: #ffe9b0;
    content: '';
  }
  .mark.start::before {
    left: -10px;
    border-radius: 5px 0 0 5px;
  }
  .mark.end::before {
    right: -10px;
    border-radius: 0 5px 5px 0;
  }
  .mark.swap {
    outline-width: 2px;
  }
  .mark.swap::before {
    position: absolute;
    top: -1px;
    left: var(--at);
    width: var(--mark);
    height: 100%;
    border: 4px solid #ffe9b0;
    border-radius: 5px;
    content: '';
  }
  .mark:focus-visible {
    outline: 5px solid var(--focus);
  }

  /* ---- words ---- */
  .status {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    text-align: center;
  }
  .headline {
    font-size: 20px;
    font-weight: 800;
    font-stretch: 88%;
    line-height: 23px;
  }
  .line {
    font-size: 15px;
    line-height: 17px;
    text-wrap: balance;
  }
  .rising.wide .status:not(.asked) {
    translate: 0 -8px;
  }
  .wide .headline {
    font-size: 28px;
    line-height: 31px;
  }
  .wide .line {
    font-size: 18px;
    line-height: 23px;
  }
  .asked .headline {
    display: none;
  }
  .asked .words {
    flex: 0 1 auto;
    text-align: left;
  }
  .asked .line {
    font-size: 16px;
    line-height: 18px;
  }
  .wide .asked .line {
    font-size: 20px;
  }

  /* ---- the own side ---- */
  .yuzbir :global(.ui-button) {
    flex: none;
    min-height: 46px;
    padding: 0 10px;
    font-size: 16px;
    line-height: 1.05;
  }
  .wide :global(.ui-button) {
    font-size: 18px;
  }
  .yuzbir :global(.over .ui-button) {
    padding: 0 24px;
    font-size: 21px;
  }
  .calls :global(.ui-button) {
    min-width: 72px;
  }
  .tools,
  .calls {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .calls {
    justify-content: flex-end;
  }
  .low .tools,
  .low .calls,
  .wide .tools,
  .wide .calls {
    flex-direction: column;
    justify-content: center;
    gap: 9px;
  }
  .count {
    font-size: 16px;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
  }
  .wide .count {
    font-size: 19px;
  }
  .pairs {
    display: block;
    font-weight: 500;
  }
  .slip {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background-color: #fdfdfb;
    background-image:
      linear-gradient(#d3e0ee 1px, transparent 1px),
      linear-gradient(90deg, #d3e0ee 1px, transparent 1px);
    background-size: 11px 11px;
    box-shadow: 0 3px 4px rgb(8 26 18 / 0.45);
    color: #1c3f94;
    font: 24px/1 var(--hand);
    rotate: -2deg;
    cursor: pointer;
  }
  .red {
    color: #b3261c;
    font-size: 19px;
  }
  :not(.wide) > .slip .side ~ .red {
    font-size: 12px;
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
  /* Not the player's own yet: it stands in front of a light strip. */
  .borrowed::before {
    position: absolute;
    right: 0;
    bottom: calc(var(--t) * -0.17);
    left: 0;
    height: calc(var(--t) * 0.12);
    background: #ffe9b0;
    content: '';
  }
  .away {
    opacity: 0;
  }

  .yuzbir > .hand {
    position: fixed;
  }
  .hand,
  .flight {
    z-index: 20;
    width: var(--t);
    pointer-events: none;
    filter: drop-shadow(0 9px 6px rgb(8 26 18 / 0.5));
  }
  .hand {
    translate: -50% -50%;
  }
  .flight {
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
</style>
