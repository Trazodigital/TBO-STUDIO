// @wish[W-02] Compartir mis datos de contacto para que TBO pueda responderme.
import { action, decoyVisitor, expect, field, openCapture, test, words } from './support/visitor';

test('the name is asked for before going on, and the other details are kept', async ({ page }) => {
  const visitor = decoyVisitor('w02');
  await openCapture(page);
  await field.phone(page).fill(visitor.phone);
  await field.company(page).fill(visitor.company);
  await field.name(page).fill('   ');
  await action.continue(page).click();
  await expect(page.getByText(words.required)).toBeVisible();
  await expect(page.getByText(words.contactBlock)).toBeVisible();
  await expect(field.phone(page)).toHaveValue(visitor.phone);
  await expect(field.company(page)).toHaveValue(visitor.company);

  await field.name(page).fill(visitor.name);
  await expect(page.getByText(words.required)).toBeHidden();
  await action.continue(page).click();
  await expect(page.getByText(words.projectBlock)).toBeVisible();
});

test('an e-mail is required and must look like one; a personal address is welcome', async ({ page }) => {
  const visitor = decoyVisitor('w02');
  await openCapture(page);
  await field.name(page).fill(visitor.name);
  await action.continue(page).click();

  await action.continue(page).click();
  await expect(page.getByText(words.required)).toBeVisible();
  await field.email(page).fill('no-es-un-correo');
  await action.continue(page).click();
  await expect(page.getByText(words.invalidEmail)).toBeVisible();
  await expect(page.getByRole('combobox')).toBeHidden();

  await field.email(page).fill(`validacion.w02.${Date.now()}@gmail.com`);
  await action.continue(page).click();
  await expect(page.getByRole('combobox')).toBeVisible();
});
