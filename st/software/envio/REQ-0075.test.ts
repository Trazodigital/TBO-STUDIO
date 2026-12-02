/**
 * Software-level test of REQ-0075 (docs/requirements/envio.md): La confirmación de aceptación permanece estable.
 *
 * @sdoc[REQ-0075]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "Cancels the timer" is seen from outside: past the client's 10 s bound after an accepted
 *   attempt, the result is still the acceptance, never a late timeout. These tests wait in
 *   real time.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, pause, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0075 — the acceptance confirmation stays stable', () => {
  it(
    'happy: when the frontend receives the 202, it closes the submission and cancels its timer',
    { timeout: 30000 },
    async () => {
      const world = await atReview();
      await world.visitor.submit();
      const accepted = await settled(world);
      await pause(10500);
      const later = world.controller.getState();
      expect([accepted.mode, accepted.pendingAttempt, later.mode, later.lastOutcome]).toEqual([
        'accepted',
        null,
        'accepted',
        { kind: 'accepted' },
      ]);
    },
  );

  it('error: 3500 ms after the 202, the capture is not restarted', { timeout: 15000 }, async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    await pause(3600);
    const page = world.page();
    expect([
      world.controller.getState().mode,
      world.controller.getState().values,
      page.includes('data-outcome="accepted"'),
      page.includes('DATOS DE CONTACTO'),
    ]).toEqual(['accepted', BRIEF, true, false]);
  });
});
