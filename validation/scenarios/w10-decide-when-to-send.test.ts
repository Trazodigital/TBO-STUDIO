// @wish[W-10] Revisar mi consulta y decidir personalmente cuándo enviarla a TBO.
import {
  action,
  answerQuestions,
  decoyVisitor,
  expect,
  field,
  giveEmail,
  giveMessage,
  openCapture,
  test,
  watchRequests,
  words,
} from './support/visitor';

test('nothing leaves for TBO until the visitor presses ENVIAR SOLICITUD on the summary', async ({ page }) => {
  const leads = watchRequests(page, '/api/lead');
  const visitor = decoyVisitor('w10');
  await openCapture(page);

  // Enter in the contact form only moves on, it never sends.
  await field.name(page).fill(visitor.name);
  await field.name(page).press('Enter');
  await expect(page.getByText(words.projectBlock)).toBeVisible();
  await giveEmail(page, visitor.email);
  await answerQuestions(page, visitor.choices);
  await giveMessage(page, visitor.message);

  await expect(page.getByText(words.brief)).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(leads).toHaveLength(0);

  await action.send(page).click();
  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 20_000 });
  expect(leads).toHaveLength(1);
});
