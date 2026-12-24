import {expect, test} from '@playwright/test';
import {
  clearPadContent,
  goToNewPad,
  writeToPad,
} from 'ep_etherpad-lite/tests/frontend-new/helper/padHelper';

// Issue ether/ep_who_did_what#147 — the report has to be reachable from the
// pad page. Since Etherpad 3.3.x the timeslider is an in-pad mode: the button
// lives in the pad toolbar (eejsBlock_editbarMenuRight), the report popup
// after the editbar, and clicking an entry sets the outer hash to #rev/N so
// pad_mode.ts mounts the history view without a reload.
test.describe('ep_who_did_what on the pad page', () => {
  test('button opens the report and an entry enters in-pad history', async ({page}) => {
    await goToNewPad(page);
    await clearPadContent(page);
    await writeToPad(page, 'Hello world');
    await page.waitForTimeout(500);
    await writeToPad(page, ' and more text');
    await page.waitForTimeout(500);

    // The button is in the pad toolbar of the outer page.
    const button = page.locator('[data-key="who_did_what"]');
    await expect(button).toBeVisible();

    await button.click();

    const popup = page.locator('#whoDidWhat');
    await expect(popup).toHaveClass(/popup-show/);
    await expect(popup).toBeVisible();

    // At least one report entry was rendered from the export route.
    const entries = page.locator('.whoDidWhatClickable');
    await expect(entries.first()).toBeVisible({timeout: 15000});
    expect(await entries.count()).toBeGreaterThan(0);

    // Entries link through the in-pad history hash form (#rev/N), not the
    // legacy standalone-timeslider form (#N).
    const href = await entries.first().getAttribute('href');
    expect(href).toMatch(/^#rev\/\d+$/);
    const expectedRev = Number((href as string).slice('#rev/'.length));

    // A marker on window proves the click did not reload the page.
    await page.evaluate(() => {
      (window as unknown as {wdwMarker?: boolean}).wdwMarker = true;
    });

    await entries.first().click();

    await expect(page.locator('body.history-mode')).toBeVisible({timeout: 15000});
    await expect.poll(() => new URL(page.url()).hash, {timeout: 15000})
        .toBe(`#rev/${expectedRev}`);
    const marker = await page.evaluate(
        () => (window as unknown as {wdwMarker?: boolean}).wdwMarker ?? false);
    expect(marker).toBe(true);
  });
});
