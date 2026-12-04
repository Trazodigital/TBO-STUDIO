// @wish[W-21] Controlar cada inicio de voz y evitar intentos automáticos innecesarios.
import { action, expect, field, openCapture, test, watchRequests, watchSockets } from './support/visitor';

test('with the microphone refused, no voice credential is asked for and the form stays usable', async ({ page }) => {
  // The visitor says no to the browser's microphone question.
  await page.addInitScript(() => {
    const refusals = { count: 0 };
    Object.assign(window, { microphoneRefusals: refusals });
    navigator.mediaDevices.getUserMedia = () => {
      refusals.count += 1;
      return Promise.reject(new DOMException('denied', 'NotAllowedError'));
    };
  });
  const tokens = watchRequests(page, '/api/voice-token');
  const sockets = watchSockets(page);
  await openCapture(page);

  await action.microphone(page).click();
  // The microphone was really asked for, and refused, once.
  const refusals = () =>
    page.evaluate(() => (window as unknown as { microphoneRefusals: { count: number } }).microphoneRefusals.count);
  await expect.poll(refusals, { message: 'the microphone was asked for', timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(5_000);
  expect(await refusals()).toBe(1);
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
  // The credential takes five seconds and then fails.
  const failed: string[] = [];
  await page.route('**/api/voice-token', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    failed.push(route.request().method());
    await route.abort('failed');
  });
  await openCapture(page);

  await action.microphone(page).click();
  await expect.poll(() => tokens.length, { message: 'the credential was asked for', timeout: 10_000 }).toBe(1);
  await action
    .microphone(page)
    .click({ force: true, timeout: 1_000 })
    .catch(() => undefined);
  // The second press really came while the start was still pending.
  expect(failed).toHaveLength(0);

  await expect.poll(() => failed.length, { message: 'the credential failed', timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(10_000);
  expect(tokens).toHaveLength(1);
  expect(failed).toHaveLength(1);
  expect(sockets).toHaveLength(0);
});

test('a new press after a failure is a new single attempt', async ({ page }) => {
  const tokens = watchRequests(page, '/api/voice-token');
  const failed: string[] = [];
  await page.route('**/api/voice-token', (route) => {
    failed.push(route.request().method());
    return route.abort('failed');
  });
  await openCapture(page);

  await action.microphone(page).click();
  await expect.poll(() => failed.length, { message: 'the first start failed', timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(5_000);
  expect(tokens).toHaveLength(1);
  await action.microphone(page).click();
  await expect.poll(() => failed.length, { message: 'the second start failed', timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(5_000);
  expect(tokens).toHaveLength(2);
});
