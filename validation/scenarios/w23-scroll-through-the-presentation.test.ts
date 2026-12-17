// @wish[W-23] Recorrer una presentación visual de TBO que avanza y se centra a medida que me desplazo.
import type { Locator, Page } from '@playwright/test';
import { expect, field, landing, openCapture, scrolled, test, words } from './support/visitor';

/** How far, in pixels, the middle of a block is from the middle of the window. */
async function offCentre(page: Page, block: Locator): Promise<number> {
  const box = await block.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  if (!box) throw new Error('the block is not on the page');
  return Math.abs(box.y + box.height / 2 - height / 2);
}

/** One wheel gesture in the middle of the window, then time for the page to settle. */
async function oneGesture(page: Page, deltaY: number): Promise<void> {
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.mouse.move(size.width / 2, size.height / 2);
  await page.mouse.wheel(0, deltaY);
  await page.waitForTimeout(2_000);
}

/** Puts the block's top at a quarter of the window, instantly, as if the visitor had just scrolled there. */
/** Opens the page at its first panel. */
async function openLanding(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText(landing.panels[0], { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(1_000);
}

async function bringNear(page: Page, selector: string): Promise<void> {
  await page.evaluate((target) => {
    const top = document.querySelector(target)!.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight / 4, behavior: 'instant' });
  }, selector);
}

test('the page tells TBO in three panels, then the inquiry, the advantages, the questions and the footer', async ({
  page,
}) => {
  await openCapture(page);
  for (const panel of landing.panels) {
    await expect(page.locator('#inicio').getByText(panel, { exact: true }).first()).toBeAttached();
  }
  const order = [
    page.locator('#inicio'),
    page.locator('#captura'),
    page.locator('#ventajas'),
    page.locator('#preguntas'),
    page.locator('footer').last(),
  ];
  let previous = -Infinity;
  for (const block of order) {
    const box = await block.boundingBox();
    expect(box, 'every part of the presentation is on the page').not.toBeNull();
    expect(box!.y).toBeGreaterThan(previous);
    previous = box!.y;
  }
  await expect(page.getByText('TBO STUDIO').first()).toBeVisible();
});

test('one gesture moves one panel, forward and back, and centres it', async ({ page }) => {
  await openLanding(page);
  const [, second, third] = landing.panels.map((words) => landing.panel(page, words));

  await oneGesture(page, 120);
  expect(await offCentre(page, second)).toBeLessThanOrEqual(24);
  await oneGesture(page, 120);
  expect(await offCentre(page, third)).toBeLessThanOrEqual(24);
  await oneGesture(page, -120);
  expect(await offCentre(page, second)).toBeLessThanOrEqual(24);
});

test('the first panel has no button; the second and the third have one arrow, and it leads to the inquiry', async ({
  page,
}) => {
  await openLanding(page);
  const panels = landing.panels.map((words) => landing.panel(page, words));
  await expect(panels[0].locator('a, button').filter({ visible: true })).toHaveCount(0);

  for (const index of [1, 2]) {
    await openLanding(page);
    for (let gesture = 0; gesture < index; gesture += 1) await oneGesture(page, 120);
    const arrow = panels[index].locator('a, button').filter({ visible: true });
    await expect(arrow).toHaveCount(1);
    await expect(panels[index].getByText(/probar el formulario/i)).toHaveCount(0);
    await arrow.click();
    await expect(page.getByText(words.contactBlock)).toBeInViewport({ timeout: 5_000 });
  }
});

for (const section of ['#ventajas', '#preguntas']) {
  test(`after scrolling near ${section}, it is centred if it fits the window, and left alone if it is taller`, async ({
    page,
  }) => {
    await openLanding(page);
    await bringNear(page, section);
    await oneGesture(page, 40);
    const block = page.locator(section);
    const box = await block.boundingBox();
    const height = page.viewportSize()!.height;
    if (box!.height <= height) {
      expect(await offCentre(page, block)).toBeLessThanOrEqual(24);
    } else {
      // A section taller than the window scrolls freely: the page stays where the visitor left it.
      const left = await scrolled(page);
      await page.waitForTimeout(2_000);
      expect(await scrolled(page)).toBe(left);
    }
  });
}

test('the footer can always be reached and read whole', async ({ page }) => {
  await openLanding(page);
  await page.keyboard.press('End');
  await page.waitForTimeout(2_500);
  const footer = page.locator('footer').last();
  const box = await footer.boundingBox();
  if (box!.height <= page.viewportSize()!.height) {
    await expect(footer).toBeInViewport({ ratio: 1 });
  } else {
    await expect(footer).toBeInViewport();
  }
});

test('the page never moves by itself while the visitor is writing in the inquiry', async ({ page }) => {
  await openCapture(page);
  await page.evaluate(() =>
    document.querySelector('#captura')!.scrollIntoView({ block: 'start', behavior: 'instant' }),
  );
  await field.name(page).click();
  await field.name(page).pressSequentially('Escribiendo');
  // The visitor nudges the page a little while the name field has the focus.
  const beforeWheel = await scrolled(page);
  await page.mouse.wheel(0, 150);
  await expect.poll(() => scrolled(page), { timeout: 3_000 }).toBeGreaterThan(beforeWheel);
  await page.waitForTimeout(500);
  const left = await scrolled(page);
  await page.waitForTimeout(2_500);
  expect(await scrolled(page)).toBe(left);
  await expect(field.name(page)).toBeFocused();
  await expect(field.name(page)).toHaveValue('Escribiendo');
});
