// @wish[W-04] Añadir un mensaje opcional y obtener un resumen de mi consulta.
import {
  action,
  answerQuestions,
  decoyVisitor,
  expect,
  field,
  giveContact,
  giveEmail,
  openCapture,
  test,
  words,
} from './support/visitor';

test('a message of several lines and a summary of everything given', async ({ page }) => {
  const visitor = decoyVisitor('w04', { phone: '', company: '' });
  await openCapture(page);
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);
  const labels = await answerQuestions(page, visitor.choices);

  await field.message(page).click();
  await page.keyboard.type('Primera línea');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Segunda línea');
  await expect(page.getByText(words.brief)).toBeHidden();
  await action.continue(page).click();

  await expect(page.getByText(words.brief)).toBeVisible();
  for (const value of [visitor.name, visitor.email, ...labels.filter((l): l is string => l !== null)]) {
    await expect(page.getByText(value, { exact: false }).first()).toBeVisible();
  }
  await expect(page.getByText(/Primera línea/)).toBeVisible();
  await expect(page.getByText(/Segunda línea/)).toBeVisible();
  // Phone and company were left empty.
  await expect(page.getByText(words.notSpecified, { exact: true })).toHaveCount(2);
});

test('no message at all is fine too', async ({ page }) => {
  const visitor = decoyVisitor('w04');
  await openCapture(page);
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);
  await answerQuestions(page, visitor.choices);
  await action.continue(page).click();
  await expect(page.getByText(words.brief)).toBeVisible();
  await expect(page.getByText(words.notSpecified, { exact: true })).toHaveCount(1);
});
