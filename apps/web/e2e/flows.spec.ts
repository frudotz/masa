import { expect, test, type Page } from '@playwright/test';

async function tabTo(
  page: Page,
  tabKey: string,
  testId: string,
  maxSteps = 45,
): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    const isFocused = await page
      .getByTestId(testId)
      .evaluate((el) => el === document.activeElement);
    if (isFocused) return;
    await page.keyboard.press(tabKey);
  }
  await expect(page.getByTestId(testId)).toBeFocused();
}

test.describe('Keyboard-only flow, dialog focus trap, invite security, and connection states', () => {
  test('completes full flow (catalogue -> room -> table -> result -> leave) by keyboard only', async ({
    page,
    browserName,
  }) => {
    const tabKey =
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Tab'
        : 'Tab';

    await page.goto('./', { waitUntil: 'networkidle' });

    // Tab to hero Create Room button and activate with Enter.
    await tabTo(page, tabKey, 'hero-create-room-btn');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('screen-lobby')).toBeVisible();

    // Host-can-see-hands notice is visible for default card game in lobby.
    await expect(page.getByTestId('lobby-trust-notice')).toContainText(
      'Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.',
    );

    // Tab to Start Match button and press Enter.
    await tabTo(page, tabKey, 'lobby-start-match-btn');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lazy-game-slot')).toBeVisible();

    // Play the lazy game slot purely by keyboard (arrow keys + Enter/Space).
    await tabTo(page, tabKey, 'demo-board', 35).catch(async () => {
      // Focus lands on the roving tabindex=0 cell inside demo-board.
      for (let i = 0; i < 35; i++) {
        const insideBoard = await page.evaluate(
          () => !!document.activeElement?.closest('[data-testid="demo-board"]'),
        );
        if (insideBoard) break;
        await page.keyboard.press(tabKey);
      }
    });

    await expect(page.locator('[data-coord="A1"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('demo-slot-live')).toContainText('A1');

    // Move across the board with arrow keys and complete match via keyboard.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-coord="B2"]')).toBeFocused();
    await page.keyboard.press('Space');

    await tabTo(page, tabKey, 'complete-preview-match-btn');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('screen-result')).toBeVisible();
    await expect(page.getByTestId('result-outcome')).toBeVisible();

    // Leave back to catalogue by keyboard.
    await tabTo(page, tabKey, 'result-leave-btn');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('screen-catalogue')).toBeVisible();
  });

  test('traps focus inside dialogs, closes on Escape, and restores focus to trigger', async ({
    page,
    browserName,
  }) => {
    const tabKey =
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Tab'
        : 'Tab';
    const shiftTabKey =
      browserName === 'webkit' && process.platform === 'darwin'
        ? 'Alt+Shift+Tab'
        : 'Shift+Tab';

    await page.goto('./settings', { waitUntil: 'networkidle' });
    const trigger = page.getByTestId('settings-reset-btn');
    await trigger.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByTestId('settings-reset-dialog');
    await expect(dialog).toBeVisible();

    // Focus must move inside dialog automatically.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            !!document.activeElement?.closest(
              '[data-testid="settings-reset-dialog"]',
            ),
        ),
      )
      .toBe(true);

    // Tab forward multiple times: focus stays trapped inside the dialog.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(tabKey);
      const stillInside = await page.evaluate(
        () =>
          !!document.activeElement?.closest(
            '[data-testid="settings-reset-dialog"]',
          ),
      );
      expect(stillInside).toBe(true);
    }

    // Shift+Tab backward: focus stays trapped inside the dialog.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press(shiftTabKey);
      const stillInside = await page.evaluate(
        () =>
          !!document.activeElement?.closest(
            '[data-testid="settings-reset-dialog"]',
          ),
      );
      expect(stillInside).toBe(true);
    }

    // Escape closes dialog and restores focus to trigger button.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('reads invite secret from fragment, clears address bar immediately, never logs it, and shows host-can-see-hands notice before joining', async ({
    page,
  }) => {
    const secret = 'inviteSecretToken987654';
    const consoleMessages: string[] = [];
    page.on('console', (msg) => consoleMessages.push(msg.text()));

    await page.goto(`./j#M4SA7K2P.${secret};g=color-cards`, {
      waitUntil: 'networkidle',
    });

    // Fragment must be stripped immediately and never placed in query string.
    const currentUrl = new URL(page.url());
    expect(currentUrl.hash).toBe('');
    expect(currentUrl.search).not.toContain(secret);
    expect(page.url()).not.toContain(secret);

    // Secret must never appear in DOM text or console logs.
    expect(consoleMessages.join('\n')).not.toContain(secret);
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain(secret);

    // Pre-join view shows invite-cleared confirmation and mandatory card-game host notice BEFORE joining.
    await expect(page.getByTestId('pre-join-card')).toBeVisible();
    await expect(
      page.getByTestId('invite-fragment-cleared-notice'),
    ).toBeVisible();
    await expect(page.getByTestId('pre-join-trust-notice')).toContainText(
      'Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.',
    );

    // Submitting without acknowledging trust notice is blocked.
    await page.getByTestId('pre-join-submit-btn').click();
    await expect(page.getByTestId('pre-join-card')).toBeVisible();

    // Acknowledge and join seat.
    await page.getByTestId('pre-join-trust-checkbox').check();
    await page.getByTestId('pre-join-submit-btn').click();
    await expect(page.getByTestId('lobby-seats-card')).toBeVisible();
  });

  test('renders all 8 connection states honestly via the fake adapter', async ({
    page,
  }) => {
    await page.goto('./room/M4SA7K2P', { waitUntil: 'networkidle' });
    const selector = page.getByTestId('demo-connection-mode-select');
    const indicator = page.getByTestId('lobby-connection-status');

    const modes = [
      'direct',
      'relay',
      'manual',
      'local',
      'reconnecting',
      'paused',
      'quota-exhausted',
      'relay-disabled',
    ] as const;

    for (const mode of modes) {
      await selector.selectOption(mode);
      await expect(indicator).toHaveAttribute('data-status', mode);
      await expect(indicator).toContainText('Önizleme verisi');
    }

    // Quota exhausted explicitly explains what still works.
    await selector.selectOption('quota-exhausted');
    const quotaBox = page.getByTestId('lobby-quota-guidance');
    await expect(quotaBox).toBeVisible();
    await expect(quotaBox).toContainText('doğrudan P2P');
    await expect(quotaBox).toContainText('yerel oyunlar');
    await expect(quotaBox).toContainText('bot');

    // Manual exchange shows ADR-0008 notice and preview offer flow.
    await selector.selectOption('manual');
    await expect(page.getByTestId('manual-limit-warning')).toContainText(
      'Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin.',
    );
    await page.getByTestId('manual-create-offer-btn').click();
    await expect(page.getByTestId('manual-offer-input')).toBeVisible();
  });
});
