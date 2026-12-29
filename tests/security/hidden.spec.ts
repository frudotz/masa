import { expect, test, type Page } from '@playwright/test';
import {
  BATAK_OFFERS,
  CARD_OFFERS,
  FLEET_OFFERS,
  okey101Asks,
  okeyAsks,
  pistiAdvice,
  pistiAsks,
} from '../../apps/web/e2e/matches';
import {
  CONNECT,
  enter,
  openRoom,
  player,
  startProduct,
  type Player,
  type Product,
} from '../../apps/web/e2e/online';
import { launchOptions } from '../../packages/network/browser/table';

/**
 * R-04 H-01..H-03: everything that reaches or stays in a browser, searched for what its player may
 * not know. The dealer of the cards holds all hands by design (ADR-0003), so it is no observer
 * here; it is the proof that the search finds a hand where there is one.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only');
test.use({
  launchOptions: [
    ({ browserName }, use) => use(launchOptions(browserName)),
    { scope: 'worker' },
  ],
});
test.describe.configure({ mode: 'default' });
test.setTimeout(120_000);

let product: Product;
test.beforeAll(async () => {
  product = await startProduct();
});
test.afterAll(() => product?.stop());

type Seen = Player & { readonly wire: string[]; link: string };

/** A player whose incoming frames are kept: those of the room, and those of the data channel. */
async function watched(browser: Parameters<typeof player>[0]): Promise<Seen> {
  const person = await player(browser);
  const wire: string[] = [];
  person.page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) =>
      wire.push(
        typeof payload === 'string' ? payload : payload.toString('latin1'),
      ),
    ),
  );
  await person.page.addInitScript(() => {
    const packets: string[] = [];
    Object.assign(globalThis, { packets });
    const { prototype } = RTCPeerConnection;
    const create = prototype.createDataChannel;
    prototype.createDataChannel = function (...input) {
      const channel = create.apply(this, input);
      channel.addEventListener('message', ({ data }) =>
        packets.push(new TextDecoder('latin1').decode(data as ArrayBuffer)),
      );
      return channel;
    };
  });
  return { ...person, wire, link: '' };
}

/** All of it as one text: frames, storage, page and console. */
async function everything({ page, wire, messages }: Seen): Promise<string> {
  const { packets, stored, html } = await page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const text = (value: unknown) =>
      JSON.stringify(value, (_key, item: unknown) => {
        if (item instanceof ArrayBuffer || ArrayBuffer.isView(item))
          return new TextDecoder('latin1').decode(item as ArrayBuffer);
        if (item instanceof Map) return [...item];
        return item;
      });
    const stored = [text({ ...localStorage }), text({ ...sessionStorage })];
    for (const { name } of await indexedDB.databases()) {
      const database = await done(indexedDB.open(name!));
      for (const store of database.objectStoreNames) {
        const all = database.transaction(store).objectStore(store);
        const [keys, values] = await Promise.all([
          done(all.getAllKeys()),
          done(all.getAll()),
        ]);
        stored.push(`${name} ${store} ${text(keys)} ${text(values)}`);
      }
      database.close();
    }
    return {
      packets: (globalThis as unknown as { packets: string[] }).packets,
      stored,
      html: document.documentElement.outerHTML,
    };
  });
  expect(
    packets.length,
    'the match runs over the data channel',
  ).toBeGreaterThan(0);
  // Bytes that were stored as JSON inside JSON have escaped quotes.
  return [...wire, ...packets, ...stored, html, ...messages]
    .join('\n')
    .replaceAll('\\', '');
}

/** Public numbers per seat. By chance they can be the same as the ids of some cards of a hand. */
const PUBLIC = /"(?:sizes|members|fines|scores|points)":\[-?\d+(?:,-?\d+)*\]/g;
/** Every place in a text that names cards: lists of numbers, and single cards. */
const mentions = (text: string): string[] =>
  text
    .replace(PUBLIC, '')
    .match(/\[\d+(?:,\d+)*\]|"(?:card|top|tile|drawn|indicator)":\d+/g) ?? [];
/** What `text` has more often than `before`. Each match has a new deck with the same card ids. */
function fresh(text: string, before: string): number[][] {
  const old = new Map<string, number>();
  for (const item of mentions(before)) old.set(item, (old.get(item) ?? 0) + 1);
  return mentions(text)
    .filter((item) => {
      const left = old.get(item) ?? 0;
      old.set(item, left - 1);
      return left <= 0;
    })
    .map((item) => item.match(/\d+/g)!.map(Number));
}
/** The most of these cards that one place names. */
const most = (places: readonly number[][], cards: readonly number[]): number =>
  Math.max(
    0,
    ...places.map(
      (place) => cards.filter((card) => place.includes(card)).length,
    ),
  );
const values = (text: string, key: string): string[] => [
  ...new Set(
    [
      ...text.matchAll(
        new RegExp(`"${key}":"(?:[\\w-]+:)?([0-9a-f]{64})"`, 'g'),
      ),
    ].map(([, value]) => value!),
  ),
];
const handOf = (page: Page): Promise<number[]> =>
  page
    .getByTestId('cards-hand')
    .locator('[data-card]')
    .evaluateAll((all) =>
      all.map((card) => Number(card.getAttribute('data-card'))),
    );

/** Presses what the tables offer, `presses` times. */
async function press(
  players: readonly Seen[],
  offers: string,
  presses: number,
  position?: { x: number; y: number },
): Promise<void> {
  let made = 0;
  for (let tries = 0; made < presses; tries++) {
    if (tries > 600) throw new Error(`Only ${made} presses`);
    for (const { page } of players) {
      const offer = page.locator(offers);
      const count = await offer.count();
      if (!count) continue;
      await offer
        .nth((made * 7 + 3) % count)
        .click({ timeout: 2_000, ...(position && { position }) })
        .then(
          () => made++,
          () => undefined,
        );
    }
    await players[0]!.page.waitForTimeout(20);
  }
  // The last move reaches everybody.
  await players[0]!.page.waitForTimeout(500);
}
const CORNER = { x: 30, y: 40 };

async function sitDown(
  browser: Parameters<typeof player>[0],
  game: string,
  names: readonly string[],
  rule?: string,
): Promise<Seen[]> {
  const host = await watched(browser);
  const link = await openRoom(host.page, product.site, game);
  if (rule) await host.page.getByTestId(rule).check();
  const players = [host];
  for (const name of names) {
    const guest = await watched(browser);
    await guest.page.goto(link);
    await enter(guest.page, name);
    await expect(host.page.getByTestId('room-seats')).toContainText(name);
    players.push(guest);
  }
  return players;
}
async function start(players: readonly Seen[], board: string): Promise<void> {
  const [host, ...guests] = players as [Seen, ...Seen[]];
  for (const { page } of guests) await page.getByTestId('room-ready').click();
  await host.page.getByTestId('room-start').click();
  for (const { page } of players)
    await expect(page.getByTestId(board)).toBeVisible(CONNECT);
}
async function resign({ page }: Seen): Promise<void> {
  await page.getByTestId('table-menu').click();
  await page.getByTestId('menu-resign').click();
  await page.getByTestId('confirm-yes').click();
}
async function rematch(players: readonly Seen[]): Promise<void> {
  const [host, ...guests] = players as [Seen, ...Seen[]];
  await host.page.getByTestId('result-again').click();
  for (const { page } of guests) {
    await expect(page.getByTestId('screen-result')).toContainText('Kurucu');
    await page.getByTestId('result-again').click();
  }
}

for (const stack of ['no', 'yes'])
  test(`cards stack=${stack}: no guest can find the hand of another one, now, at the end or in a rematch`, async ({
    browser,
  }) => {
    const players = await sitDown(
      browser,
      'color-cards',
      ['Derya', 'Nazlı'],
      `rule-stack-${stack}`,
    );
    const [host, rival, observer] = players as [Seen, Seen, Seen];

    let before = '';
    let last = '';
    const search = async (moment: string, hand: readonly number[]) => {
      expect(hand.length, moment).toBeGreaterThanOrEqual(3);
      const [dealer, owner, other] = await Promise.all(players.map(everything));
      expect(most(fresh(dealer!, ''), hand), `${moment}: search works`).toBe(
        hand.length,
      );
      expect(most(fresh(owner!, ''), hand), `${moment}: search works`).toBe(
        hand.length,
      );
      const seen = fresh(other!, before);
      expect(seen.length, moment).toBeGreaterThan(2);
      // The table also has short lists of small numbers, such as who is ready.
      const cards = seen.filter((place) => place.some((id) => id > 20));
      const own = hand.filter((id) => id > 20);
      expect(own.length, moment).toBeGreaterThan(0);
      expect(most(cards, own), `${moment}: a card of the hand`).toBe(0);
      expect(most(seen, hand), `${moment}: a part of the hand`).toBeLessThan(3);
      last = other!;
      // The dealer knows it, and its page still shows only its own.
      const shown = await host.page
        .locator('[data-card]')
        .evaluateAll((all) =>
          all.map((card) => card.getAttribute('data-card')),
        );
      expect(
        hand.filter((id) => shown.includes(String(id))),
        moment,
      ).toEqual([]);
      expect(most(fresh(host.messages.join(), ''), hand)).toBeLessThan(1);
      // The digest of a view has no salt, so whoever has it could find a small hand by trying. The
      // salts of the sealed moves and events are what keeps those from the same fate.
      const digests = values(owner!, 'digest');
      const salts = values(dealer!, 'salt');
      expect(digests.length, `${moment}: digests`).toBeGreaterThan(0);
      // A deal certifies the public table only. The first secret salt comes with the first move.
      if (moment !== 'first match, dealt')
        expect(salts.length, `${moment}: salts`).toBeGreaterThan(0);
      for (const value of [...digests, ...salts])
        expect(other!.includes(value), `${moment}: digest or salt`).toBe(false);
    };

    for (const round of ['first match', 'rematch']) {
      await start(players, 'cards-hand');
      await search(`${round}, dealt`, await handOf(rival.page));
      await press(players, CARD_OFFERS, 12, CORNER);
      const hand = await handOf(rival.page);
      await search(`${round}, played`, hand);

      await resign(observer);
      await resign(host);
      for (const { page } of players)
        await expect(page.getByTestId('screen-result')).toBeVisible();
      await search(`${round}, result`, hand);
      before = last;
      if (round === 'first match') await rematch(players);
    }
    for (const { problems, close } of players) {
      expect(problems).toEqual([]);
      await close();
    }
  });

const tilesOf = (page: Page): Promise<number[]> =>
  page
    .locator('[data-tile]')
    .evaluateAll((all) =>
      all.map((tile) => Number(tile.getAttribute('data-tile'))),
    );
/** Everybody draws from the pile and throws, so nobody has a tile that others have seen. */
async function drawAndThrow(
  players: readonly Seen[],
  turns: number,
): Promise<void> {
  for (let made = 0, tries = 0; made < turns; tries++) {
    if (tries > 1500) throw new Error(`Only ${made} turns`);
    for (const { page } of players) {
      const asks = (await okeyAsks(page)) ?? (await okey101Asks(page));
      if (asks === 'draw')
        await page.locator('[data-pile], [data-testid="okey-pile"]').click();
      if (asks !== 'discard') continue;
      const tiles = page.locator('[data-tile]');
      const count = await tiles.count();
      await tiles.first().click();
      await page.locator('[data-own]').click();
      const anyway = page.getByTestId('okey-101-anyway');
      if (await anyway.count()) await anyway.click();
      await expect(tiles).toHaveCount(count - 1);
      made++;
    }
    await players[0]!.page.waitForTimeout(20);
  }
}

/**
 * An own rack is stored as [tile, row, place]. Row and place are small numbers, but not tiles. The
 * faces of a laid set say what its tiles stand for: numbers of a colour, not tiles either.
 */
const withoutPlaces = (text: string): string =>
  text
    .replace(/\[(\d+),[012],\d+\]/g, '[$1]')
    .replace(/faces(\\*"):\[[\d,]*\]/g, 'faces$1:[]')
    .replace(/data-faces=(\\*)"[\d,]*\\*"/g, '');

for (const [game, option, answers] of [
  ['okey', 'colour', ['no', 'yes']],
  ['okey-101', 'rising', ['no', 'yes']],
  ['okey-101', 'form', ['pairs']],
] as const)
  for (const value of answers)
    test(`${game} ${option}=${value}: no guest can find the rack of another one, or how somebody arranges it`, async ({
      browser,
    }) => {
      // With partners a fourth person, who sits opposite the one whose rack is searched for.
      const partnered = value === 'pairs';
      const players = await sitDown(
        browser,
        game,
        partnered ? ['Derya', 'Nazlı', 'Ozan'] : ['Derya', 'Nazlı'],
        `rule-${option}-${value}`,
      );
      const [host, rival] = players as [Seen, Seen];
      const observer = players[partnered ? 3 : 2]!;
      let before = '';
      for (const round of ['first match', 'rematch']) {
        await start(players, `${game}-rack`);
        for (const moment of ['dealt', 'played', 'result']) {
          if (moment === 'played') await drawAndThrow(players, 5);
          const hand = await tilesOf(rival.page);
          const own = hand.filter((id) => id > 20);
          if (moment === 'result') {
            await resign(observer);
            for (const { page } of players)
              await expect(page.getByTestId('screen-result')).toBeVisible();
          }
          const where = `${round}, ${moment}`;
          const [dealer, owner, other] = (
            await Promise.all([host, rival, observer].map(everything))
          ).map(withoutPlaces);
          expect(own.length, where).toBeGreaterThan(5);
          for (const text of [dealer!, owner!])
            expect(most(fresh(text, ''), hand), `${where}: search works`).toBe(
              hand.length,
            );
          const seen = fresh(other!, before);
          expect(seen.length, where).toBeGreaterThan(2);
          const tiles = seen.filter((place) => place.some((id) => id > 20));
          expect(
            tiles.filter((place) => most([place], own) > 0),
            `${where}: a tile of the rack`,
          ).toEqual([]);
          for (const value of [
            ...values(owner!, 'digest'),
            ...values(dealer!, 'salt'),
          ])
            expect(other!.includes(value), `${where}: digest or salt`).toBe(
              false,
            );
          const shown = await tilesOf(host.page);
          expect(
            hand.filter((id) => shown.includes(id)),
            where,
          ).toEqual([]);
          // The order on the rack is kept on the device of its owner alone.
          expect(owner!).toContain(`masa-${game}-racks`);
          for (const { wire, page } of [host, observer]) {
            const packets = await page.evaluate(
              () => (globalThis as unknown as { packets: string[] }).packets,
            );
            expect([...wire, ...packets].join()).not.toContain('racks');
          }
          if (moment === 'result') before = other!;
        }
        if (round === 'first match') await rematch(players);
      }
      for (const { problems, close } of players) {
        expect(problems).toEqual([]);
        await close();
      }
    });

for (const game of ['okey', 'okey-101'])
  test(`${game}: moving tiles on the rack sends nothing`, async ({
    browser,
  }) => {
    const players = await sitDown(browser, game, ['Derya']);
    const [host, guest] = players as [Seen, Seen];
    await start(players, `${game}-rack`);
    // The host begins and thinks, so the table is quiet.
    const asks = game === 'okey' ? okeyAsks : okey101Asks;
    await expect.poll(() => asks(host.page)).toBe('discard');
    const sent = async () =>
      (await Promise.all([
        host.page.evaluate(
          () => (globalThis as unknown as { packets: string[] }).packets.length,
        ),
        host.wire.length,
      ])) as [number, number];
    await host.page.waitForTimeout(1_000);
    const before = await sent();
    const order = await tilesOf(guest.page);
    await guest.page.getByTestId(`${game}-sort-pairs`).click();
    await guest.page
      .getByTestId(game === 'okey' ? 'okey-sort-runs' : 'okey-101-sort-sets')
      .click();
    await guest.page.locator('[data-tile]').first().click();
    await guest.page.locator('[data-tile]').last().click();
    expect(await tilesOf(guest.page)).not.toEqual(order);
    await host.page.waitForTimeout(1_000);
    expect(await sent()).toEqual(before);
    for (const { close } of players) await close();
  });

const pistiHand = (page: Page): Promise<number[]> =>
  page
    .getByTestId('pisti-card')
    .evaluateAll((all) =>
      all.map((card) => Number(card.getAttribute('data-card'))),
    );
/** The cards that were dealt last, as the dealer keeps them: four a seat, the middle, the stock. */
function dealOf(text: string, hand: readonly number[]) {
  const [deal] = [...text.matchAll(/\[(?:\d+,){51}\d+\]/g)]
    .map(([list]) => JSON.parse(list) as number[])
    .filter((deal) => hand.every((card) => deal.slice(4, 8).includes(card)));
  const middle = deal!.slice(16, 20);
  // The last card of the middle is turned, but a jack goes under it.
  while (middle.at(-1)! % 13 === 10) middle.unshift(middle.pop()!);
  return { centre: middle.slice(0, 3), stock: deal!.slice(20) };
}

const OWN_MOVE =
  /"action":\{"revision":\d+,"payload":\{"sealed":"[^"]+"\},"opening":\{"action":\{[^}]*\},"salt":"[0-9a-f]{64}"\}\}/g;

test('pişti: no guest can find another hand, the cards under the pile or the stock', async ({
  browser,
}) => {
  const players = await sitDown(browser, 'pisti', ['Derya', 'Nazlı']);
  const [host, rival, observer] = players as [Seen, Seen, Seen];
  let before = ['', ''];
  let searched = 0;
  for (const round of ['first match', 'rematch']) {
    await start(players, 'pisti-hand');
    let deal: ReturnType<typeof dealOf> | undefined;
    for (const moment of ['dealt', 'played', 'result']) {
      if (moment === 'played')
        for (let made = 0, tries = 0; made < 5; tries++) {
          if (tries > 1500) throw new Error(`Only ${made} cards`);
          for (const { page } of players) {
            if ((await pistiAsks(page)) !== 'play') continue;
            const card = page.locator(
              `[data-card="${await pistiAdvice(page)}"]`,
            );
            await card.click();
            // It has left the hand once the move is certified.
            await expect(card).toHaveCount(0);
            made++;
          }
          await host.page.waitForTimeout(20);
        }
      const hand = await pistiHand(rival.page);
      if (moment === 'result') {
        await resign(observer);
        for (const { page } of players)
          await expect(page.getByTestId('screen-result')).toBeVisible();
      }
      const where = `${round}, ${moment}`;
      const [dealer, owner, other] = (await Promise.all(
        players.map(everything),
      )) as [string, string, string];
      expect(hand.length, where).toBeGreaterThan(1);
      for (const text of [dealer, owner])
        expect(most(fresh(text, ''), hand), `${where}: search works`).toBe(
          hand.length,
        );
      // The table also has short lists of small numbers, such as the sizes of the hands.
      const large = (ids: readonly number[]) => ids.filter((id) => id > 20);
      const places = [owner, other].map((text, i) =>
        fresh(text, before[i]!).filter((place) => large(place).length > 0),
      ) as [number[][], number[][]];
      expect(most(places[1], large(hand)), `${where}: a card of the hand`).toBe(
        0,
      );
      searched += large(hand).length;
      if (moment === 'dealt') deal = dealOf(dealer, hand);
      const { centre, stock } = deal!;
      expect(stock, where).toHaveLength(32);
      for (const seen of places)
        expect(most(seen, large(stock)), `${where}: the stock`).toBe(0);
      if (moment === 'dealt')
        for (const seen of places)
          expect(most(seen, large(centre)), `${where}: the centre`).toBe(0);
      // The own last move, with its salt, may still wait in the own storage.
      const others = other.replace(OWN_MOVE, '');
      for (const value of [
        ...values(owner, 'digest'),
        ...values(dealer, 'salt'),
      ])
        expect(others.includes(value), `${where}: digest or salt`).toBe(false);
      const shown = await pistiHand(host.page);
      expect(
        hand.filter((id) => shown.includes(id)),
        where,
      ).toEqual([]);
      if (moment === 'result') before = [owner, other];
    }
    if (round === 'first match') await rematch(players);
  }
  expect(searched).toBeGreaterThan(3);
  for (const { problems, close } of players) {
    expect(problems).toEqual([]);
    await close();
  }
});

test('fleet: the ships of the other one stay unknown until the end, also in a rematch', async ({
  browser,
}) => {
  const players = await sitDown(browser, 'fleet', ['Derya']);
  const old: string[] = [];
  for (const round of ['first match', 'rematch']) {
    await start(players, 'fleet-board');
    await press(players, FLEET_OFFERS, 10);
    const texts = await Promise.all(players.map(everything));
    for (const [seat, own] of texts.entries()) {
      const other = texts[1 - seat]!;
      // The own secret is stored together with the ships.
      const salts = values(own, 'salt').filter((salt) => !old.includes(salt));
      expect(salts.length, `${round}: the search works`).toBe(1);
      expect(other.includes(salts[0]!), `${round}: salt`).toBe(false);
      const ships = /"layout":(\[\{.*?\}\])/.exec(
        own.slice(own.lastIndexOf('"layout"', own.indexOf(salts[0]!))),
      )![1]!;
      expect(ships.length).toBeGreaterThan(50);
      expect(other.includes(ships), `${round}: ships`).toBe(false);
      await expect(
        players[1 - seat]!.page.getByTestId('target-sea').locator(
          '[data-ships]',
        ),
      ).not.toHaveAttribute('data-ships', '5');
    }
    old.push(...texts.flatMap((text) => values(text, 'salt')));
    if (round === 'rematch') break;
    await resign(players[0]!);
    for (const { page } of players)
      await expect(page.getByTestId('screen-result')).toBeVisible();
    old.push(
      ...(await Promise.all(players.map(everything))).flatMap((text) =>
        values(text, 'salt'),
      ),
    );
    await rematch(players);
  }
  for (const { problems, close } of players) {
    expect(problems).toEqual([]);
    await close();
  }
});

for (const form of ['auction', 'pairs', 'spades'])
  test(`Batak (${form}) keeps unplayed cards and private openings out of the other guest through result and rematch`, async ({
    browser,
  }) => {
    const players = await sitDown(browser, 'batak', ['Derya', 'Nazlı']);
    const [host] = players as [Seen, Seen, Seen];
    if (form !== 'auction')
      await host.page.getByTestId('rule-form-' + form).check();
    const previous = new Map<Seen, string>();
    const ids = (page: Page, name: string) =>
      page
        .locator(`[${name}]`)
        .evaluateAll(
          (all, name) => all.map((c) => Number(c.getAttribute(name))),
          name,
        );
    let laid = 0;
    for (const match of [1, 2]) {
      await start(players, 'batak-hand');
      const dealt = new Map<Seen, readonly number[]>();
      for (const person of players)
        dealt.set(person, await ids(person.page, 'data-card'));
      for (const phase of ['auction', 'play', 'end']) {
        if (phase === 'play') await press(players, BATAK_OFFERS, 10);
        // Everybody sees the hand that lies open in pairs, so a closed one is searched for.
        const open = (await ids(host.page, 'data-open')).length > 0;
        const all = [
          ...(await ids(host.page, 'data-open')),
          ...(await ids(host.page, 'data-card')),
        ];
        const lies = (person: Seen) =>
          person !== host &&
          open &&
          dealt.get(person)!.some((card) => all.includes(card));
        const guests = players.slice(1) as [Seen, Seen];
        const [rival, observer] = lies(guests[0])
          ? [guests[1], guests[0]]
          : guests;
        // Who plays the open hand has it below and the own one above.
        const hand = [
          ...(await ids(rival.page, 'data-card')),
          ...(await ids(rival.page, 'data-open')),
        ].filter((card) => dealt.get(rival)!.includes(card));
        expect(hand.length).toBeGreaterThan(5);
        if (open && phase !== 'auction') laid++;
        if (phase === 'end') {
          await resign(observer);
          for (const { page } of players)
            await expect(page.getByTestId('screen-result')).toBeVisible();
        }
        const texts = new Map<Seen, string>();
        await Promise.all(
          players.map(async (person) =>
            texts.set(person, await everything(person)),
          ),
        );
        const dealer = texts.get(host)!;
        const owner = texts.get(rival)!;
        const other = texts.get(observer)!;
        const where = `match ${match}, ${phase}`;
        for (const text of [dealer, owner])
          expect(most(fresh(text, ''), hand), where).toBe(hand.length);
        const seen = fresh(other, previous.get(observer) ?? '');
        expect(
          most(
            seen,
            hand.filter((c) => c > 13),
          ),
          where,
        ).toBe(0);
        expect(most(seen, hand), where).toBeLessThan(5);
        const shown = [
          ...(await ids(observer.page, 'data-card')),
          ...(await ids(observer.page, 'data-open')),
        ];
        expect(
          shown.filter((c) => hand.includes(c)),
          where,
        ).toEqual([]);
        const theirs = other.replace(OWN_MOVE, '');
        for (const value of [
          ...values(owner, 'digest'),
          ...values(dealer, 'salt'),
        ])
          expect(theirs.includes(value), where).toBe(false);
        if (phase === 'end')
          for (const [person, text] of texts) previous.set(person, text);
      }
      if (match === 1) await rematch(players);
    }
    // The search was made while a hand lay open.
    expect(laid > 0).toBe(form === 'pairs');
    for (const { close, problems } of players) {
      expect(problems).toEqual([]);
      await close();
    }
  });
