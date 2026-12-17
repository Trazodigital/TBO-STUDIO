// @wish[W-22] Revisar un resumen estable y poder volver a corregirlo sin perder información.
import { action, decoyVisitor, expect, field, reachBrief, test, words } from './support/visitor';

test('going back from the summary keeps every detail, and a correction shows in the new summary', async ({ page }) => {
  const visitor = decoyVisitor('w22');
  const labels = await reachBrief(page, visitor);

  await action.backToCapture(page).click();
  await expect(page.getByText(words.brief, { exact: true })).toBeHidden();
  await expect(field.name(page)).toHaveValue(visitor.name);
  await expect(field.email(page)).toHaveValue(visitor.email);

  const company = `${visitor.company} corregida`;
  await field.company(page).fill(company);
  await action.reviewAgain(page).first().click();
  await expect(page.getByText(words.brief, { exact: true })).toBeVisible();
  for (const value of [visitor.name, visitor.email, visitor.phone, company, visitor.message, ...labels]) {
    if (value) await expect(page.getByText(value).first()).toBeVisible();
  }
});

test('a wrong e-mail written while correcting is caught before the summary', async ({ page }) => {
  const visitor = decoyVisitor('w22');
  await reachBrief(page, visitor);

  await action.backToCapture(page).click();
  await field.email(page).fill('no-es-un-correo');
  await action.reviewAgain(page).first().click();
  await expect(page.getByText(words.invalidEmail)).toBeVisible();
  await expect(page.getByText(words.brief, { exact: true })).toBeHidden();
  await expect(field.name(page)).toHaveValue(visitor.name);
});

test('the summary does not change by itself while the visitor reads it', async ({ page }) => {
  const visitor = decoyVisitor('w22');
  await reachBrief(page, visitor);
  const before = await page.locator('body').innerText();
  await page.waitForTimeout(5_000);
  expect(await page.locator('body').innerText()).toBe(before);
});
