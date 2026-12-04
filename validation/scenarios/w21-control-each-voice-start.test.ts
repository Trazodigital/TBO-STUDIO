// @wish[W-21] Controlar cada inicio de voz y evitar intentos automáticos innecesarios.
import { action, expect, field, openCapture, test, watchRequests, watchSockets } from './support/visitor';

test('with the microphone refused, no voice credential is asked for and the form stays usable', async ({ page }) => {
  // The visitor says no to the browser's microphone question.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  const tokens = watchRequests(page, '/api/voice-token');
  const sockets = watchSockets(page);
  await openCapture(page);

  await action.microphone(page).click();
  await page.waitForTimeout(5_000);
  expect(tokens).toHaveLength(0);
  expect(sockets).toHaveLength(0);
  await field.name(page).fill('Sigo escribiendo');
  await expect(field.name(page)).toHaveValue('Sigo escribiendo');
});

test('one press is one attempt: pressing again while it starts, or a failure, asks for nothing more', async ({
  page,
}) => {
  const tokens = watchRequests(page, '/api/voice-token');
  const sockets = watchSockets(page);
  // The credential takes three seconds and then fails.
  await page.route('**/api/voice-token', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.abort('failed');
  });
  await openCapture(page);

  await action.microphone(page).click();
  await action
    .microphone(page)
    .click({ force: true, timeout: 1_000 })
    .catch(() => undefined);
  await page.waitForTimeout(15_000);
  expect(tokens).toHaveLength(1);
  expect(sockets).toHaveLength(0);
});

test('a new press after a failure is a new single attempt', async ({ page }) => {
  const tokens = watchRequests(page, '/api/voice-token');
  await page.route('**/api/voice-token', (route) => route.abort('failed'));
  await openCapture(page);

  await action.microphone(page).click();
  await page.waitForTimeout(5_000);
  expect(tokens).toHaveLength(1);
  await action.microphone(page).click();
  await page.waitForTimeout(5_000);
  expect(tokens).toHaveLength(2);
});
