// @wish[W-24] Llegar a cualquier sección desde la navegación, sin encontrar enlaces que no llevan a ningún sitio.
import type { Page } from '@playwright/test';
import {
  expect,
  field,
  landing,
  openCapture,
  reachableIndexes,
  reachableLink,
  scrolled,
  test,
  watchRequests,
  watchSockets,
  words,
} from './support/visitor';

type Link = { href: string | null; target: string | null; text: string; lands: boolean | null };

/** Every element that looks like a link, where it points and, for an internal one, whether its destination exists. */
function everyLink(page: Page): Promise<Link[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('a, [role="link"]')].map((link) => {
      const href = link.getAttribute('href');
      return {
        href,
        target: link.getAttribute('target'),
        text: (link.textContent ?? '').trim(),
        lands: href && href.startsWith('#') && href.length > 1 ? document.querySelector(href) !== null : null,
      };
    }),
  );
}

function checkLinks(links: Link[]): void {
  expect(links.length, 'the page has links').toBeGreaterThan(0);
  const external = new Set<string>();
  for (const link of links) {
    const name = `the link "${link.text}" (${link.href ?? 'no address'})`;
    expect(link.href, `${name} goes somewhere`).toBeTruthy();
    expect(link.href, `${name} goes somewhere`).not.toMatch(/^(#|javascript:.*)$/i);
    if (link.href!.startsWith('#')) {
      expect(landing.sections, `${name} points to one of the four sections`).toContain(link.href);
      expect(link.lands, `${name} has its section on the page`).toBe(true);
    } else {
      const address = link.href!.replace(/\/+$/, '');
      expect(landing.github, `${name} is one of the two GitHub profiles`).toContain(address);
      expect(link.target, `${name} opens in another tab`).toBe('_blank');
      external.add(address);
    }
  }
  expect([...external].sort()).toEqual([...landing.github].sort());
}

test('every link on the page, menu included, leads to one of the four sections or to one of the two GitHub profiles', async ({
  page,
}) => {
  await openCapture(page);
  checkLinks(await everyLink(page));
  await landing.menuButton(page).click();
  await expect(page.getByRole('button', { name: /cerrar/i })).toBeVisible();
  checkLinks(await everyLink(page));
});

test('the navbar shows only its sections and MENU, and scrolls away with the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCapture(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  for (const name of landing.navbar) {
    await expect(page.getByRole('link', { name: new RegExp(name, 'i') }).first()).toBeInViewport();
  }
  for (const section of landing.sections) await reachableLink(page, section);
  await expect(landing.menuButton(page)).toBeInViewport();
  await expect(page.getByText(/^news$/i).filter({ visible: true })).toHaveCount(0);

  const navbarLink = await reachableLink(page, '#captura');
  await page.evaluate(() =>
    document.querySelector('#preguntas')!.scrollIntoView({ block: 'start', behavior: 'instant' }),
  );
  await page.waitForTimeout(2_000);
  await expect(navbarLink).not.toBeInViewport();
});

for (const section of landing.sections) {
  test(`the navbar and the footer both lead to ${section}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openCapture(page);
    // From the navbar, at the top of the page.
    if (section !== '#inicio') {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await (await reachableLink(page, section)).click();
      await expect(page.locator(section)).toBeInViewport({ timeout: 5_000 });
    }
    // From the footer, at the bottom of the page.
    await page.locator('footer').last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(2_000);
    await page.locator('footer').last().locator(`a[href="${section}"]`).click();
    await expect(page.locator(section)).toBeInViewport({ timeout: 5_000 });
  });
}

test('the menu opens over the whole page, holds the page still, and closes with Cerrar, Escape or a section', async ({
  page,
}) => {
  await openCapture(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const close = page.getByRole('button', { name: /cerrar/i });

  // Escape with the menu closed does nothing to the page.
  const before = await scrolled(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1_000);
  expect(await scrolled(page)).toBe(before);

  await landing.menuButton(page).click();
  await expect(close).toBeVisible();
  const openAt = await scrolled(page);
  for (const section of landing.sections) await reachableLink(page, section);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(1_000);
  expect(await scrolled(page), 'the page does not move while the menu is open').toBe(openAt);
  await page.keyboard.press('Escape');
  await expect(close).toBeHidden();
  expect(await scrolled(page), 'Escape closes the menu where the visitor was').toBe(openAt);

  await landing.menuButton(page).click();
  await expect(close).toBeVisible();
  const reopenedAt = await scrolled(page);
  await close.click();
  await expect(close).toBeHidden();
  expect(await scrolled(page), 'Cerrar closes the menu where the visitor was').toBe(reopenedAt);

  await landing.menuButton(page).click();
  await (await reachableLink(page, '#ventajas')).click();
  await expect(close).toBeHidden();
  await expect(page.locator('#ventajas')).toBeInViewport({ timeout: 5_000 });
});

test('on a narrow screen the sections are reached through the menu button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCapture(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  // At the top, no section link beyond the brand (#inicio) can be pressed: the navbar shows only TBO STUDIO and the menu button.
  for (const section of landing.sections.slice(1)) {
    expect(await reachableIndexes(page, `a[href="${section}"]`), `no link to ${section} at hand`).toEqual([]);
  }
  await landing.menuButton(page).click();
  await page.getByRole('dialog').locator('a[href="#captura"]').click();
  await expect(page.getByText(words.contactBlock)).toBeInViewport({ timeout: 5_000 });
});

test('moving around and opening a GitHub profile keep the inquiry as it was, and send nothing', async ({
  page,
  context,
}) => {
  // GitHub itself is not part of the product: the new tab is answered locally.
  await context.route(/^https:\/\/github\.com\//, (route) => route.fulfill({ body: 'GitHub' }));
  const leads = watchRequests(page, '/api/lead');
  const tokens = watchRequests(page, '/api/voice-token');
  const sockets = watchSockets(page);
  await openCapture(page);
  await field.name(page).fill('Consulta a medio completar');
  await field.company(page).fill('Empresa a medio completar');

  for (const section of ['#ventajas', '#preguntas', '#inicio', '#captura']) {
    await landing.menuButton(page).click();
    await (await reachableLink(page, section)).click();
    await expect(page.locator(section)).toBeInViewport({ timeout: 5_000 });
  }
  await page.locator('footer').last().scrollIntoViewIfNeeded();
  for (const profile of landing.github) {
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('footer').last().locator(`a[href^="${profile}"]`).click(),
    ]);
    expect(tab.url()).toContain(profile);
    await tab.close();
  }

  await expect(field.name(page)).toHaveValue('Consulta a medio completar');
  await expect(field.company(page)).toHaveValue('Empresa a medio completar');
  expect(leads).toHaveLength(0);
  expect(tokens).toHaveLength(0);
  expect(sockets).toHaveLength(0);
});
