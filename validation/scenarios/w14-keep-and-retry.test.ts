// @wish[W-14] Conservar mi consulta ante fallos para poder corregirla o reintentar enviarla.
import { action, decoyVisitor, deliveredRow, expect, reachBrief, test, words } from './support/visitor';

test('a dropped connection keeps the inquiry and sending it again works', async ({ page }) => {
  const visitor = decoyVisitor('w14');
  await reachBrief(page, visitor);

  await page.route('**/api/lead', (route) => route.abort('internetdisconnected'));
  await action.send(page).click();
  await expect(action.send(page)).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText(visitor.name).first()).toBeVisible();
  await expect(page.getByText(visitor.email).first()).toBeVisible();
  await expect(page.getByText(words.accepted)).toBeHidden();

  await page.unroute('**/api/lead');
  await action.send(page).click();
  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 20_000 });
  await deliveredRow(visitor);
});

test('a server that never answers is given up after ten seconds, keeping the inquiry', async ({ page }) => {
  const visitor = decoyVisitor('w14');
  await reachBrief(page, visitor);

  // The request is held and never answered.
  await page.route('**/api/lead', () => undefined);
  await action.send(page).click();
  await expect(action.send(page)).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(visitor.name).first()).toBeVisible();
  await expect(page.getByText(words.accepted)).toBeHidden();
});
