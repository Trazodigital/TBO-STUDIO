// @wish[W-25] Conocer las ventajas y resolver dudas frecuentes con textos breves que sólo afirman lo que el producto hace.
import type { Page } from '@playwright/test';
import { expect, openCapture, test } from './support/visitor';

/** The six questions: the accordion's buttons, which say whether they are open. */
const questions = (page: Page) => page.locator('#preguntas').locator('[aria-expanded]');

async function openQuestions(page: Page): Promise<string[]> {
  const states: string[] = [];
  for (let index = 0; index < (await questions(page).count()); index += 1) {
    states.push((await questions(page).nth(index).getAttribute('aria-expanded')) ?? 'false');
  }
  return states;
}

/**
 * Phrases that would promise a reply time or give a figure nobody measures:
 * the crew's reading of "sin promesas de plazo de respuesta y sin métricas que
 * nadie mide". The guided demo of this wish reads every text in full.
 */
const promises = [
  /\b(respond|contest|contact|escrib|llam)\w*[^.\n]{0,40}\b(en|dentro de|antes de)\s+(menos de\s+)?\d+\s*(minutos?|min|horas?|h|d[ií]as?)\b/i,
  /\b24\s*\/\s*7\b/,
  /\b\d+(?:[.,]\d+)?\s*%/,
  /\b\d+(?:[.,]\d+)?\s*x\b/i,
];

test('the advantages are a title and three cards, with nothing around them', async ({ page }) => {
  await openCapture(page);
  const advantages = page.locator('#ventajas');
  await advantages.scrollIntoViewIfNeeded();
  await expect(advantages.getByText('¿Por qué elegir TBO Studio?')).toBeVisible();
  for (const card of ['Velocidad', 'Privacidad', 'Rendimiento']) {
    await expect(advantages.getByText(card, { exact: false }).first()).toBeVisible({ timeout: 5_000 });
  }
  await expect(page.getByText(/diferenciales clave/i)).toHaveCount(0);
  await expect(page.getByText(/conoce más/i)).toHaveCount(0);
});

test('six questions, the first one open, never two open at once, and pressing the open one closes it', async ({
  page,
}) => {
  await openCapture(page);
  await page.locator('#preguntas').scrollIntoViewIfNeeded();
  await expect(page.getByText(/claridad total/i)).toHaveCount(0);
  await expect(questions(page)).toHaveCount(6);
  expect(await openQuestions(page)).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);

  await questions(page).nth(2).click();
  await expect.poll(() => openQuestions(page)).toEqual(['false', 'false', 'true', 'false', 'false', 'false']);
  await questions(page).nth(2).click();
  await expect.poll(() => openQuestions(page)).toEqual(['false', 'false', 'false', 'false', 'false', 'false']);
});

test('the sixth question tells which projects TBO takes on, the same kinds the inquiry offers', async ({ page }) => {
  await openCapture(page);
  const faq = page.locator('#preguntas');
  await faq.scrollIntoViewIfNeeded();
  await questions(page).nth(5).click();
  for (const kind of [
    /landing/i,
    /e-?commerce/i,
    /aplicaci\w* web/i,
    /redise\w*|migraci\w*/i,
    /automatizaci\w*[^.]{0,20}\bIA\b/i,
    /otros proyectos|tu proyecto es otro/i,
  ]) {
    await expect(faq.getByText(kind).filter({ visible: true }).first(), `${kind}`).toBeVisible({ timeout: 5_000 });
  }
});

test('no text on the page promises a reply time or quotes a figure nobody measures', async ({ page }) => {
  await openCapture(page);
  await page.locator('#preguntas').scrollIntoViewIfNeeded();
  const texts = [await page.locator('body').innerText()];
  for (let index = 0; index < 6; index += 1) {
    await questions(page).nth(index).click();
    await page.waitForTimeout(500);
    texts.push(await page.locator('#preguntas').innerText());
  }
  for (const text of texts) {
    for (const promise of promises) expect(text, `${promise}`).not.toMatch(promise);
  }
});

test('the footer holds only the brand, a short line, the four sections, the copyright and the two GitHub links', async ({
  page,
}) => {
  await openCapture(page);
  const footer = page.locator('footer').last();
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByText(/TBO STUDIO/i).first()).toBeVisible();
  await expect(footer.getByText(/Trazodigital/).first()).toBeVisible();
  await expect(footer.getByText(/©|copyright/i).first()).toBeVisible();
  for (const absent of [/^soluci[oó]n$/i, /^arquitectura$/i, /^legal$/i]) {
    await expect(footer.getByText(absent)).toHaveCount(0);
  }
  for (const section of ['#inicio', '#captura', '#ventajas', '#preguntas']) {
    await expect(footer.locator(`a[href="${section}"]`)).toHaveCount(1);
  }
  await expect(footer.locator('a[href^="http"]')).toHaveCount(2);
});
