// @wish[W-01] Conocer los servicios de TBO e iniciar una consulta de proyecto.
import { action, decoyVisitor, expect, giveContact, giveEmail, openCapture, test, words } from './support/visitor';

test('the visitor lands straight on the inquiry and finds every kind of project TBO offers', async ({ page }) => {
  await openCapture(page);
  // No choice of route first: the contact form and the voice option are both there.
  await expect(page.getByText(words.contactBlock)).toBeVisible();
  await expect(action.microphone(page)).toBeVisible();

  const visitor = decoyVisitor('w01');
  await giveContact(page, visitor);
  await giveEmail(page, visitor.email);
  await page.getByRole('combobox').click();
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options).toHaveCount(6);
  for (const kind of [/landing/i, /e-?commerce|tienda/i, /web/i, /redise|migraci/i, /automatizaci|\bia\b/i, /otro/i]) {
    await expect(options.filter({ hasText: kind }).first()).toBeVisible();
  }
});
