// @wish[W-28] Conservar la estética Silk Veil Liquid Glass del prototipo con el video del cliente y fuentes del sistema, sin recursos visuales de terceros.
import type { Page } from '@playwright/test';
import { action, expect, field, landing, openCapture, stagingUrl, test, words } from './support/visitor';

const visual = new Set(['font', 'image', 'media', 'stylesheet']);
const systemFonts = new Set(['helvetica neue', 'helvetica', 'arial', 'sans-serif']);

/** The font families the visitor's browser uses for an element, as written in its style. */
function fontFamilies(page: Page, selector: string): Promise<string[]> {
  return page.evaluate(
    (query) =>
      getComputedStyle(document.querySelector(query)!)
        .fontFamily.split(',')
        .map((family) =>
          family
            .trim()
            .replace(/^["']|["']$/g, '')
            .toLowerCase(),
        ),
    selector,
  );
}

test('every picture, video, style and font comes from the product itself, and the text uses system fonts', async ({
  page,
}) => {
  const own = new URL(stagingUrl()).origin;
  const fetched: { type: string; url: string }[] = [];
  page.on('request', (request) => {
    if (visual.has(request.resourceType()) && /^https?:/.test(request.url())) {
      fetched.push({ type: request.resourceType(), url: request.url() });
    }
  });
  await openCapture(page);
  // Down to the footer and back, so that anything loaded on the way is seen.
  for (const section of [...landing.sections, '#inicio']) {
    await page.evaluate((target) => document.querySelector(target)!.scrollIntoView({ behavior: 'instant' }), section);
    await page.waitForTimeout(1_000);
  }
  await landing.menuButton(page).click();
  await page.waitForTimeout(1_000);

  expect(
    fetched.filter((resource) => resource.type === 'font'),
    'no font is downloaded',
  ).toEqual([]);
  expect(
    fetched.filter((resource) => new URL(resource.url).origin !== own),
    'no visual resource from a third party',
  ).toEqual([]);
  expect(
    fetched.some((resource) => resource.type === 'media'),
    "the client's video is served by the product",
  ).toBe(true);
  for (const selector of ['body', 'footer']) {
    for (const family of await fontFamilies(page, selector)) {
      expect(systemFonts, `${selector} uses only system fonts`).toContain(family);
    }
  }
});

test('when the video cannot load, the whole page is still there and the inquiry works', async ({ page }) => {
  let refused = 0;
  await page.route('**/*', (route) => {
    if (route.request().resourceType() === 'media') {
      refused += 1;
      return route.abort('failed');
    }
    return route.fallback();
  });
  await openCapture(page);
  await expect.poll(() => refused, { message: 'the video was asked for, and refused' }).toBeGreaterThan(0);
  for (const section of landing.sections) await expect(page.locator(section)).toHaveCount(1);
  for (const panel of landing.panels) await expect(page.getByText(panel, { exact: true }).first()).toBeVisible();
  await expect(action.microphone(page)).toBeVisible();
  await field.name(page).fill('Sin video');
  await action.continue(page).click();
  await expect(page.getByText(words.projectBlock)).toBeVisible();
});

test('from 1024 px the form is on the left and the voice panel on the right; below, the form comes first', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCapture(page);
  let form = (await field.name(page).boundingBox())!;
  let voice = (await landing.voicePanel(page).boundingBox())!;
  expect(voice.x, 'the voice panel is to the right of the form').toBeGreaterThanOrEqual(form.x + form.width);

  await page.setViewportSize({ width: 1000, height: 900 });
  await page.waitForTimeout(500);
  form = (await field.name(page).boundingBox())!;
  voice = (await landing.voicePanel(page).boundingBox())!;
  expect(voice.y, 'below 1024 px the voice panel comes after the form').toBeGreaterThanOrEqual(form.y + form.height);
});
