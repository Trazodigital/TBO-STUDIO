// @wish[W-26] Reconocer el estado de la voz en un panel limpio, con el orbe, su estado y el micrófono.
import { action, decoyVisitor, expect, landing, openCapture, reachBrief, test } from './support/visitor';

test('at rest the voice panel holds only the orb, MODO REPOSO ACTIVO and the microphone', async ({ page }) => {
  await openCapture(page);
  const panel = landing.voicePanel(page);
  await expect(panel.getByText(landing.resting)).toBeVisible();
  await expect(panel.getByRole('button', { name: /micr[oó]fono|voz/i })).toBeVisible();
  await expect(panel.getByRole('heading')).toHaveCount(0);
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  await expect(panel.getByText(landing.connecting)).toHaveCount(0);
  await expect(page.locator('#captura').getByText(/gemini live/i)).toHaveCount(0);
});

test('Conectando shows only while voice starts, and a failure notice stays until the next press', async ({ page }) => {
  // The first start waits three seconds for its credential and then fails; the second gets none for twenty seconds.
  let starts = 0;
  await page.route('**/api/voice-token', async (route) => {
    starts += 1;
    if (starts === 1) {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      return route.abort('failed');
    }
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    return route.abort('failed');
  });
  await openCapture(page);
  const panel = landing.voicePanel(page);
  await expect(panel.getByText(landing.resting)).toBeVisible();
  const atRest = (await panel.innerText()).trim();

  await action.microphone(page).click();
  await expect(panel.getByText(landing.connecting)).toBeVisible({ timeout: 3_000 });

  // After the failure: the orb at rest, no Conectando, and a notice that was not there before.
  await expect(panel.getByText(landing.resting)).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByText(landing.connecting)).toHaveCount(0);
  await expect.poll(async () => (await panel.innerText()).trim(), { timeout: 5_000 }).not.toBe(atRest);
  const before = new Set(atRest.split(/\n+/).map((line) => line.trim()));
  const notice = (await panel.innerText())
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !before.has(line));
  expect(notice.length, 'a failure notice in the voice panel').toBeGreaterThan(0);

  await page.waitForTimeout(5_000);
  for (const line of notice) await expect(panel.getByText(line, { exact: true }).first()).toBeVisible();

  await action.microphone(page).click();
  await expect(panel.getByText(landing.connecting)).toBeVisible({ timeout: 3_000 });
  for (const line of notice) await expect(page.getByText(line, { exact: true })).toHaveCount(0);
});

test('in TU BRIEF the panel keeps its clean look at rest, without the microphone', async ({ page }) => {
  await reachBrief(page, decoyVisitor('w26'));
  await expect(page.getByText(landing.resting).first()).toBeVisible();
  await expect(action.microphone(page).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('#captura').getByText(/gemini live/i)).toHaveCount(0);
  await expect(page.getByText(landing.connecting)).toHaveCount(0);
});
