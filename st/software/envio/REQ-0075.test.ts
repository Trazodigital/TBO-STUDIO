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
 * - "Long after" is 60 s after the 202: the first 9.6 s in real time, past the client's 9.5 s
 *   bound (an AbortSignal.timeout, which fake timers do not reach), the rest on fake timers
 *   (st/support/product.ts, fastForward), which drive every other timer and clock of the page.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, fastForward, pause, settled, useProduct } from '../../support/product';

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

  it(
    'error: long after the 202 (60 s), the acceptance is still shown and the capture has not been reset',
    { timeout: 30000 },
    async () => {
      const world = await atReview();
      await world.visitor.submit();
      await settled(world);
      await pause(9600);
      await fastForward(60_000 - 9600);
      const page = world.page();
      expect([
        world.controller.getState().mode,
        world.controller.getState().values,
        page.includes('data-outcome="accepted"'),
        page.includes('DATOS DE CONTACTO'),
      ]).toEqual(['accepted', BRIEF, true, false]);
    },
  );
});
