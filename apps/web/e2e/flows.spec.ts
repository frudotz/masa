import { expect, test, type Page } from '@playwright/test';

const HAND_NOTICE =
  'Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.';

const tabKey = (browserName: string) =>
  browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';

async function tabTo(page: Page, key: string, testId: string): Promise<void> {
  const target = page.getByTestId(testId);
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

test.describe('Ways through the site', () => {
  test('from home to a table, a move, the end and back, by keyboard only', async ({
    page,
    browserName,
  }) => {
    const key = tabKey(browserName);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await tabTo(page, key, 'home-game-checkers');
    await page.keyboard.press('Enter');

    await tabTo(page, key, 'room-start');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('checkers-board')).toBeVisible();

    // The table offers its first piece to people who use the keyboard.
    const board = page.getByTestId('checkers-board');
    const piece = board.locator('.piece[role="button"]').first();
    await expect(piece).toBeVisible();
    for (let i = 0; i < 12; i++) {
      if (await piece.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press(key);
    }
    await expect(piece).toBeFocused();
    const from = await piece.getAttribute('data-square');
    await page.keyboard.press('Enter');
    await expect(board.locator('[data-target]').first()).toBeFocused();
    await page.keyboard.press('Space');
    await expect(
      board.locator(`.piece[data-square="${from}"]`),
      'the piece has left its square',
    ).toHaveCount(0);

    await tabTo(page, key, 'table-menu');
    await page.keyboard.press('Enter');
    await tabTo(page, key, 'menu-resign');
    await page.keyboard.press('Enter');
    await tabTo(page, key, 'confirm-yes');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('screen-result')).toBeVisible();
    await expect(page.getByTestId('result-title')).not.toBeEmpty();
    await tabTo(page, key, 'result-leave');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('screen-home')).toBeVisible();
  });

  test('two people play on one device', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await page.getByTestId('home-game-chess').click();
    await page.getByTestId('room-same-device').click();
    const board = page.getByTestId('chess-board');
    const first = await page.getByTestId('turn').innerText();
    await board.locator('.piece[data-square="12"]').click();
    await board.locator('[data-target="28"]').click();
    await expect(page.getByTestId('turn')).not.toHaveText(first);
    await board.locator('.piece[data-square="52"]').click();
    await board.locator('[data-target="36"]').click();
    await expect(page.getByTestId('turn')).toHaveText(first);
  });

  test('a pawn that arrives becomes the piece the player names', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await page.getByTestId('home-game-chess').click();
    await page.getByTestId('room-same-device').click();
    const board = page.getByTestId('chess-board');
    for (const [from, to] of [
      [8, 24],
      [49, 33],
      [24, 33],
      [48, 40],
      [33, 40],
      [55, 47],
      [40, 48],
      [47, 39],
      [48, 57],
    ]) {
      await board
        .locator(`.piece[role="button"][data-square="${from}"]`)
        .click();
      await board.locator(`[data-target="${to}"]`).click();
    }
    await expect(page.getByTestId('promotion-dialog')).toBeVisible();
    await page.getByTestId('promote-n').click();
    await expect(page.getByTestId('promotion-dialog')).toHaveCount(0);
    await expect(page.getByText('axb8=A', { exact: true })).toBeVisible();
  });

  test('dialogs keep the focus, close on Escape and give it back', async ({
    page,
    browserName,
  }) => {
    const key = tabKey(browserName);
    await page.goto('./settings');
    const trigger = page.getByTestId('settings-reset');
    await trigger.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByTestId('settings-reset-dialog');
    await expect(dialog).toBeVisible();
    const inside = () =>
      dialog.evaluate((el) => el.contains(document.activeElement));
    await expect.poll(inside).toBe(true);
    for (const step of [...Array(6).fill(key), ...Array(4).fill('back')]) {
      await page.keyboard.press(
        step === 'back' ? key.replace('Tab', 'Shift+Tab') : step,
      );
      expect(await inside()).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('the secret of an invite leaves the address at once and is shown nowhere', async ({
    page,
  }) => {
    const secret = 'inviteSecretToken987654';
    const messages: string[] = [];
    page.on('console', (message) => messages.push(message.text()));
    await page.goto(`./j#M4SA7K2P.${secret};g=color-cards`);

    expect(new URL(page.url()).hash).toBe('');
    expect(page.url()).not.toContain(secret);
    expect(messages.join('\n')).not.toContain(secret);
    expect(await page.locator('body').innerText()).not.toContain(secret);

    // Who deals the cards is said before anybody knocks.
    await expect(page.getByTestId('door-form')).toBeVisible();
    await expect(page.getByTestId('invite-cleared')).toBeVisible();
    await expect(page.getByTestId('trust-note')).toHaveText(HAND_NOTICE);
    await expect(page.getByTestId('address-note')).toHaveText(
      'Doğrudan bağlanınca masadakilerin cihazları birbirinin ağ adresini görür.',
    );
    await page.getByTestId('door-name-input').fill('Derya');
    await page.getByTestId('door-knock').click();
    await expect(page.getByTestId('room-ready')).toBeVisible();
    await expect(page.getByTestId('trust-note')).toHaveText(HAND_NOTICE);
    await expect(page.getByTestId('room-seats')).toContainText('Derya');
  });

  test('a code typed at home leads to the door', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('home-code-input').fill('ab');
    await page.getByTestId('home-code-submit').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByTestId('home-code-input').fill('m4sa 7k2p');
    await page.getByTestId('home-code-submit').click();
    await expect(page.getByTestId('door-form')).toBeVisible();
    await expect(page.getByTestId('room-code')).toHaveText('M4SA 7K2P');
  });

  test('the room says plainly how it is connected', async ({ page }) => {
    await page.goto('./room/M4SA7K2P');
    const choose = page.getByTestId('trial-state-select');
    const state = page.getByTestId('connection-state');
    for (const mode of [
      'direct',
      'relay',
      'manual',
      'local',
      'reconnecting',
      'paused',
      'quota-exhausted',
      'relay-disabled',
    ]) {
      await choose.selectOption(mode);
      await expect(state).toHaveAttribute('data-status', mode);
    }
    await choose.selectOption('quota-exhausted');
    await expect(page.getByTestId('connection-note')).toContainText(
      '00:00 UTC',
    );
    // What still works without the quota.
    await expect(page.getByTestId('connection-note')).toContainText(
      'Süren doğrudan maçlar, aynı cihazda oyun ve botlar çalışıyor.',
    );

    await choose.selectOption('relay-disabled');
    await page.getByTestId('use-manual').click();
    await expect(page.getByTestId('manual-limit-warning')).toContainText(
      'Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin.',
    );
    await expect(page.getByTestId('manual-offer-input')).toBeVisible();
  });

  test('knocking, being let in, waiting and being refused', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('home-game-race-board').click();
    const choose = page.getByTestId('trial-state-select');
    const seats = page.getByTestId('room-seats');
    const free = await seats.getByText('boş').count();

    await choose.selectOption('knock');
    await expect(page.getByTestId('room-knock')).toContainText('Nazlı');
    await page.getByTestId('knock-let-in').click();
    await expect(page.getByTestId('room-knock')).toHaveCount(0);
    await expect(seats.getByText('boş')).toHaveCount(free - 1);

    await choose.selectOption('door-waiting');
    await expect(page.getByTestId('door-waiting')).toBeVisible();
    await choose.selectOption('door-refused');
    await expect(page.getByTestId('door-refused')).toBeVisible();
  });
});
