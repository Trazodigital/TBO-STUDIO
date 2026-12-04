// @wish[W-11] Evitar envíos adicionales mientras mi solicitud está pendiente de respuesta.
import { action, decoyVisitor, deliveredRow, expect, reachBrief, test, watchRequests, words } from './support/visitor';

test('pressing send again while the first send is pending sends nothing more', async ({ page }) => {
  const leads = watchRequests(page, '/api/lead');
  const visitor = decoyVisitor('w11');
  await reachBrief(page, visitor);

  // A slow connection: the request waits six seconds before it leaves the browser.
  const slowed: string[] = [];
  await page.route('**/api/lead', async (route) => {
    slowed.push(route.request().method());
    await new Promise((resolve) => setTimeout(resolve, 6_000));
    await route.continue();
  });
  await action.send(page).click();
  for (let press = 0; press < 3; press++) {
    await action
      .send(page)
      .click({ force: true, timeout: 1_000 })
      .catch(() => undefined);
  }
  // The extra presses really came while the first send was still pending.
  expect(slowed).toHaveLength(1);
  expect(await page.getByText(words.accepted).isVisible()).toBe(false);

  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 30_000 });
  expect(leads).toHaveLength(1);
  expect(slowed).toHaveLength(1);
  await deliveredRow(visitor);
});
