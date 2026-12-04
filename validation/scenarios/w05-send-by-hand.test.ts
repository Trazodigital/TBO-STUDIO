// @wish[W-05] Completar y enviar mi consulta manualmente, sin cuenta ni asistencia de voz.
import {
  action,
  decoyVisitor,
  deliveredRow,
  expect,
  reachBrief,
  rowHoldsAnswer,
  test,
  watchRequests,
  watchSockets,
  words,
} from './support/visitor';

test('typed from start to end, with no account and no voice, the inquiry reaches TBO', async ({ page }) => {
  const tokens = watchRequests(page, '/api/voice-token');
  const sockets = watchSockets(page);
  const visitor = decoyVisitor('w05');

  const labels = await reachBrief(page, visitor);
  await action.send(page).click();
  await expect(page.getByText(words.accepted)).toBeVisible({ timeout: 20_000 });

  const row = await deliveredRow(visitor);
  expect(row).toContain(visitor.name);
  expect(row).toContain(visitor.email);
  visitor.choices.forEach((choice, question) => {
    if (choice !== null) expect(rowHoldsAnswer(row, question, choice, labels[question] ?? '')).toBe(true);
  });
  expect(tokens).toHaveLength(0);
  expect(sockets).toHaveLength(0);
});
