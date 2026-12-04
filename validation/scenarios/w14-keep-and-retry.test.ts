// @wish[W-14] Conservar mi consulta ante fallos para poder corregirla o reintentar enviarla.
import { action, decoyVisitor, deliveredRow, expect, reachBrief, test, words } from './support/visitor';

test('a dropped connection keeps the inquiry and sending it again works', async ({ page }) => {
  const visitor = decoyVisitor('w14');
  await reachBrief(page, visitor);

  const dropped: string[] = [];
  await page.route('**/api/lead', (route) => {
    dropped.push(route.request().method());
    return route.abort('internetdisconnected');
  });
  await action.send(page).click();
  // The send really left and its connection really dropped.
  await expect.poll(() => dropped.length, { message: 'the send was dropped', timeout: 15_000 }).toBe(1);
  await expect(action.send(page)).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText(visitor.name).first()).toBeVisible();
  await expect(page.getByText(visitor.email).first()).toBeVisible();
  await expect(page.getByText(words.accepted)).toBeHidden();

  await page.unroute('**/api/lead');
  await action.send(page).click();
  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 20_000 });
  expect(dropped).toHaveLength(1);
  await deliveredRow(visitor);
});

test('a server that never answers is given up after ten seconds, keeping the inquiry', async ({ page }) => {
  const visitor = decoyVisitor('w14');
  await reachBrief(page, visitor);

  // Every send is held and never answered.
  const held: string[] = [];
  await page.route('**/api/lead', (route) => {
    held.push(route.request().method());
  });
  await action.send(page).click();
  await expect.poll(() => held.length, { message: 'the send was held', timeout: 15_000 }).toBe(1);
  await expect(action.send(page)).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByText(visitor.name).first()).toBeVisible();
  await expect(page.getByText(words.accepted)).toBeHidden();

  // Given up for real: the visitor can send the same inquiry again.
  await action.send(page).click();
  await expect.poll(() => held.length, { message: 'the retried send left', timeout: 15_000 }).toBe(2);
});
