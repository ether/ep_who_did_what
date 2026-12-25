import {expect, Page, test} from '@playwright/test';
import {
  clearPadContent,
  getPadBody,
  goToNewPad,
  writeToPad,
} from 'ep_etherpad-lite/tests/frontend-new/helper/padHelper';

// Maintainer review of the pad page report popup: it must behave like core's
// own toolbar popups (#settings/#users) — rendered inside #editorcontainerbox
// so it sits below the toolbar, one popup at a time, closed by Escape and by a
// click outside — and its entries must report a share of the pad that never
// exceeds 100%.
const BUTTON = '[data-key="who_did_what"]';
const POPUP = '#whoDidWhat';

// The popup fades/scales in over 300ms (core's .popup transition), so wait for
// the transition before measuring its box.
const settle = async (page: Page) => {
  await page.waitForTimeout(500);
};

const openReport = async (page: Page) => {
  await page.locator(BUTTON).click();
  await expect(page.locator(POPUP)).toHaveClass(/popup-show/);
  await settle(page);
};

const expectClosed = async (page: Page) => {
  await expect(page.locator(POPUP)).not.toHaveClass(/popup-show/);
};

test.describe('ep_who_did_what report popup on the pad page', () => {
  test.beforeEach(async ({page}) => {
    // Desktop width used in the review screenshot.
    await page.setViewportSize({width: 1200, height: 800});
    await goToNewPad(page);
    await clearPadContent(page);
    await writeToPad(page, 'Hello world');
    await page.waitForTimeout(500);
  });

  test('opens below the toolbar and leaves the settings button clickable',
      async ({page}) => {
        await openReport(page);

        const popup = await page.locator(POPUP).boundingBox();
        const editbar = await page.locator('#editbar').boundingBox();
        expect(popup).toBeTruthy();
        expect(editbar).toBeTruthy();
        // The popup starts below the toolbar instead of covering it.
        expect(popup!.y).toBeGreaterThanOrEqual(editbar!.y + editbar!.height);

        // Opening Settings closes the report and opens Settings.
        await page.locator('[data-key="settings"]').click();
        await expect(page.locator('#settings')).toHaveClass(/popup-show/);
        await expectClosed(page);
      });

  test('closes on a second click on the button', async ({page}) => {
    await openReport(page);
    await page.locator(BUTTON).click();
    await expectClosed(page);
  });

  test('closes on Escape', async ({page}) => {
    await openReport(page);
    await page.keyboard.press('Escape');
    await expectClosed(page);
  });

  test('closes on a click in the pad text', async ({page}) => {
    await openReport(page);
    await (await getPadBody(page)).click();
    await expectClosed(page);
  });

  test('reports no entry with a percentage above 100', async ({page}) => {
    await openReport(page);
    const entries = page.locator('.whoDidWhatClickable');
    await expect(entries.first()).toBeVisible({timeout: 15000});
    const texts = await entries.allTextContents();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      for (const match of text.matchAll(/(\d+(?:\.\d+)?)%/g)) {
        expect(Number(match[1])).toBeLessThanOrEqual(100);
      }
    }
  });

  test('shows a message when the report request fails', async ({page}) => {
    // Core's import/export rate limiter answers HTTP 429 after repeated
    // opens; the popup must show a localized message instead of staying empty.
    await page.route('**/export/whoDidWhat', (route) => route.fulfill({
      status: 429,
      contentType: 'text/plain',
      body: 'Too Many Requests',
    }));
    await openReport(page);
    const message = page.locator('#whoDidWhatOutput');
    await expect(message).toContainText(
        'The report could not be loaded. Please try again in a minute.',
        {timeout: 15000});
  });

  test('fits the screen width on a narrow viewport', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await openReport(page);
    const popup = await page.locator(POPUP).boundingBox();
    expect(popup).toBeTruthy();
    expect(popup!.x).toBeGreaterThanOrEqual(0);
    expect(popup!.x + popup!.width).toBeLessThanOrEqual(390);

    // Entries must wrap inside the popup instead of being cut off at its
    // right edge: no entry may be wider than its own box, and every entry
    // must stay within the viewport.
    const entries = page.locator('.whoDidWhatClickable');
    await expect(entries.first()).toBeVisible({timeout: 15000});
    const count = await entries.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const entry = entries.nth(i);
      const sizes = await entry.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(sizes.scrollWidth, `entry ${i} overflows its box`).
          toBeLessThanOrEqual(sizes.clientWidth);
      const box = await entry.boundingBox();
      expect(box).toBeTruthy();
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
  });
});
