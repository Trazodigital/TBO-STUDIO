// @wish[W-11] Evitar envíos adicionales mientras mi solicitud está pendiente de respuesta.
import { action, decoyVisitor, deliveredRow, expect, reachBrief, test, watchRequests, words } from './support/visitor';

test('pressing send again while the first send is pending sends nothing more', async ({ page }) => {
  const leads = watchRequests(page, '/api/lead');
  const visitor = decoyVisitor('w11');
  await reachBrief(page, visitor);

  // A slow connection: the request waits three seconds before it leaves the browser.
  await page.route('**/api/lead', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.continue();
  });
  await action.send(page).click();
  for (let press = 0; press < 3; press++) {
    await action
      .send(page)
      .click({ force: true, timeout: 1_000 })
      .catch(() => undefined);
  }

  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 30_000 });
  expect(leads).toHaveLength(1);
  await deliveredRow(visitor);
});
