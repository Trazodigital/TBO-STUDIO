// @wish[W-03] Describir mi proyecto mediante preguntas sencillas, pudiendo omitir información opcional.
import {
  action,
  decoyVisitor,
  expect,
  field,
  giveContact,
  giveEmail,
  giveMessage,
  openCapture,
  test,
  words,
} from './support/visitor';

test('four simple questions, any of them can be skipped, and the skipped ones read "Sin especificar"', async ({
  page,
}) => {
  const visitor = decoyVisitor('w03');
  await openCapture(page);
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);

  // Question 1: answered by choosing an option, which moves on by itself.
  await page.getByRole('combobox').click();
  await page.getByRole('listbox').getByRole('option').first().click();
  // Question 2: skipped.
  await action.skip(page).click();
  // Question 3: opening and closing the list does not move on.
  await page.getByRole('combobox').click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(field.message(page)).toBeHidden();
  await page.getByRole('combobox').click();
  await page.getByRole('listbox').getByRole('option').first().click();
  // Question 4: skipped, which leads to the optional message.
  await action.skip(page).click();
  await expect(field.message(page)).toBeVisible();

  await giveMessage(page, visitor.message);
  await expect(page.getByText(words.notSpecified, { exact: true })).toHaveCount(2);
});
