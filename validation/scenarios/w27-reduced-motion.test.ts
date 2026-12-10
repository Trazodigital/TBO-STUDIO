// @wish[W-27] Usar la página completa sin animaciones cuando pido movimiento reducido.
import type { Page } from '@playwright/test';
import {
  expect,
  field,
  landing,
  openCapture,
  reachableLink,
  runningAnimations,
  scrolled,
  test,
} from './support/visitor';

/** Whether every background video on the page is paused (true when there is none). */
function videoStill(page: Page): Promise<boolean> {
  return page.evaluate(() => [...document.querySelectorAll('video')].every((video) => video.paused));
}

/** Nothing moves: the video is paused and the browser runs no animation or transition. */
async function nothingMoves(page: Page, when: string): Promise<void> {
  expect(await videoStill(page), `${when}: the video is paused`).toBe(true);
  expect(await runningAnimations(page), `${when}: no animation runs`).toBe(0);
}

test('asked for before the page loads, nothing on the page moves, and voice still shows its state', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCapture(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(1_000);
  await nothingMoves(page, 'on arrival');

  // A gesture over the narrative panels: no fog, blur or zoom.
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height / 2);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(100);
  await nothingMoves(page, 'moving between panels');

  // The menu opens without its staggered entry.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await landing.menuButton(page).click();
  await page.waitForTimeout(100);
  await nothingMoves(page, 'opening the menu');

  // A section is reached at once, without an animated scroll.
  await (await reachableLink(page, '#ventajas')).click();
  await page.waitForTimeout(100);
  const landed = await scrolled(page);
  await page.waitForTimeout(1_500);
  expect(await scrolled(page), 'the page jumped to the section at once').toBe(landed);
  await expect(page.locator('#ventajas')).toBeInViewport();
  await nothingMoves(page, 'arriving at the advantages');

  await expect(landing.voicePanel(page).getByText(landing.resting)).toBeVisible();
});

test('asked for with the page open, the page stops moving and the inquiry keeps what was typed', async ({ page }) => {
  await openCapture(page);
  await field.name(page).fill('Movimiento reducido');
  await field.company(page).fill('Empresa sin animaciones');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(1_000);
  await nothingMoves(page, 'after the preference changed');
  await expect(field.name(page)).toHaveValue('Movimiento reducido');
  await expect(field.company(page)).toHaveValue('Empresa sin animaciones');
  await expect(landing.voicePanel(page).getByText(landing.resting)).toBeVisible();
});
