// @wish[W-01] Conocer TBO y sus servicios en una página de presentación e iniciar desde ella una consulta de proyecto.
import type { Page } from '@playwright/test';
import {
  action,
  decoyVisitor,
  expect,
  field,
  giveContact,
  giveEmail,
  landing,
  reachableLink,
  test,
  words,
} from './support/visitor';

/** The kinds of project TBO takes on, as the amended W-01 lists them. */
const kinds = [/landing/i, /e-?commerce|tienda/i, /web/i, /redise|migraci/i, /automatizaci|\bia\b/i, /otro/i];

/** Opens the site at its presentation, and checks the visitor meets TBO before the inquiry. */
async function openPresentation(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText(landing.panels[0], { exact: true }).first()).toBeInViewport();
  await expect(page.getByText('TBO STUDIO').first()).toBeVisible();
  await expect(page.getByText(words.contactBlock)).not.toBeInViewport();
  await page.waitForTimeout(1_000);
}

/** One wheel gesture in the middle of the window, then time for the page to settle. */
async function oneGesture(page: Page): Promise<void> {
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.mouse.move(size.width / 2, size.height / 2);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(1_500);
}

/** Arriving at the inquiry, the contact form and the voice option are both at hand: no choice of route first. */
async function atTheInquiry(page: Page): Promise<void> {
  await expect(page.getByText(words.contactBlock)).toBeInViewport({ timeout: 5_000 });
  await expect(field.name(page)).toBeVisible();
  await expect(field.phone(page)).toBeVisible();
  await expect(field.company(page)).toBeVisible();
  await expect(action.microphone(page)).toBeVisible();
}

const ways: [string, (page: Page) => Promise<void>][] = [
  [
    'by scrolling',
    async (page) => {
      for (let gesture = 0; gesture < 8; gesture += 1) {
        if (await page.getByText(words.contactBlock).isVisible()) {
          const box = await page.getByText(words.contactBlock).boundingBox();
          if (box && box.y >= 0 && box.y + box.height <= page.viewportSize()!.height) return;
        }
        await oneGesture(page);
      }
    },
  ],
  ['by the navigation', async (page) => (await reachableLink(page, '#captura')).click()],
  [
    "by the second panel's arrow",
    async (page) => {
      await oneGesture(page);
      await landing.panel(page, landing.panels[1]).locator('a, button').filter({ visible: true }).click();
    },
  ],
];

for (const [way, reach] of ways) {
  test(`from the presentation, the visitor reaches the inquiry ${way}`, async ({ page }) => {
    await openPresentation(page);
    await reach(page);
    await atTheInquiry(page);
  });
}

test('the presentation tells which projects TBO takes on, without completing any data', async ({ page }) => {
  await openPresentation(page);
  const faq = page.locator('#preguntas');
  await faq.scrollIntoViewIfNeeded();
  await faq.locator('[aria-expanded]').nth(5).click();
  for (const kind of kinds) {
    await expect(faq.getByText(kind).filter({ visible: true }).first(), `${kind}`).toBeVisible({ timeout: 5_000 });
  }
});

test('the inquiry started from the presentation offers every kind of project TBO takes on', async ({ page }) => {
  await openPresentation(page);
  await (await reachableLink(page, '#captura')).click();
  await atTheInquiry(page);

  const visitor = decoyVisitor('w01');
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);
  await page.getByRole('combobox').click();
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options).toHaveCount(6);
  for (const kind of kinds) {
    await expect(options.filter({ hasText: kind }).first()).toBeVisible();
  }
});
