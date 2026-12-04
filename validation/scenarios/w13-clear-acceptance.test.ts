// @wish[W-13] Recibir confirmación clara de aceptación, sin promesas de seguimiento comercial completado.
import { action, decoyVisitor, expect, reachBrief, test, words } from './support/visitor';

test('the acceptance stays on screen and the inquiry is closed', async ({ page }) => {
  await reachBrief(page, decoyVisitor('w13'));
  await action.send(page).click();
  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 20_000 });

  // Longer than the prototype's 3.5-second reset: nothing goes back to an empty form.
  await page.waitForTimeout(5_000);
  await expect(page.getByText(words.accepted)).toBeVisible();
  await expect(page.getByText(words.contactBlock)).toBeHidden();
  await expect(action.send(page)).toBeHidden();
});
