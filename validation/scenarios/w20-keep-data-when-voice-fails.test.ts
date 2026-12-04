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

const failures: [string, (page: Page) => Promise<unknown>][] = [
  [
    'the voice credential cannot be obtained',
    (page) => page.route('**/api/voice-token', (route) => route.abort('failed')),
  ],
  [
    'the voice connection is cut',
    (page) => page.routeWebSocket(/generativelanguage\.googleapis\.com/, (socket) => socket.close({ code: 1011 })),
  ],
];

for (const [what, breakVoice] of failures) {
  test(`when ${what}, what was typed stays and the visitor finishes by writing`, async ({ page }) => {
    const visitor = decoyVisitor('w20');
    await breakVoice(page);
    await openCapture(page);
    await field.name(page).fill(visitor.name);
    await field.company(page).fill(visitor.company);

    await action.microphone(page).click();
    await page.waitForTimeout(5_000);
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
