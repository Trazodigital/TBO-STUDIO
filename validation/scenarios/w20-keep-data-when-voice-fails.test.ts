// @wish[W-20] Conservar mis datos si falla la voz y poder continuar escribiendo.
import type { Page } from '@playwright/test';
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
  words,
} from './support/visitor';

// Each failure is simulated in the visitor's browser and records every time it struck.
const failures: [string, (page: Page, struck: string[]) => Promise<unknown>][] = [
  [
    'the voice credential cannot be obtained',
    (page, struck) =>
      page.route('**/api/voice-token', (route) => {
        struck.push(route.request().url());
        return route.abort('failed');
      }),
  ],
  [
    'the voice connection is cut',
    (page, struck) =>
      page.routeWebSocket(/generativelanguage\.googleapis\.com/, (socket) => {
        struck.push(socket.url());
        return socket.close({ code: 1011 });
      }),
  ],
];

for (const [what, breakVoice] of failures) {
  test(`when ${what}, what was typed stays and the visitor finishes by writing`, async ({ page }) => {
    const visitor = decoyVisitor('w20');
    const struck: string[] = [];
    await breakVoice(page, struck);
    await openCapture(page);
    await field.name(page).fill(visitor.name);
    await field.company(page).fill(visitor.company);

    await action.microphone(page).click();
    // The failure really happened: one credential request refused, or one voice connection cut.
    await expect
      .poll(() => struck.length, { message: `${what}: the simulated failure struck`, timeout: 15_000 })
      .toBe(1);
    await page.waitForTimeout(2_000);
    expect(struck).toHaveLength(1);
    await expect(field.name(page)).toHaveValue(visitor.name);
    await expect(field.company(page)).toHaveValue(visitor.company);

    await field.phone(page).fill(visitor.phone);
    await action.continue(page).click();
    await expect(page.getByText(words.projectBlock)).toBeVisible();
    await giveEmail(page, visitor.email);
    await answerQuestions(page, visitor.choices);
    await giveMessage(page, visitor.message);
    for (const value of [visitor.name, visitor.company, visitor.phone, visitor.email]) {
      await expect(page.getByText(value).first()).toBeVisible();
    }
  });
}
