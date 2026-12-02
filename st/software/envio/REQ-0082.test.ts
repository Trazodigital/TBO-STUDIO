/**
 * Software-level test of REQ-0082 (docs/requirements/envio.md): El reintento confirmado inicia un ciclo independiente.
 *
 * @sdoc[REQ-0082]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the client's own bound (10 s, REQ-0144)
 *   ends the wait. These tests wait for that bound in real time.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, openSilentLead, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0082 — a confirmed retry starts an independent cycle', () => {
  it(
    'happy: with the brief kept after a failure, a confirmed retry sets a new pending, a new POST and a new 10 s timer',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ answered: 1 }));
      world.outside.webhook.script = 'server-error';
      await world.visitor.submit();
      await settled(world);
      const retriedAt = performance.now();
      await world.visitor.submit();
      const pending = world.controller.getState();
      const ended = await settled(world, 12000);
      const waitedSeconds = (performance.now() - retriedAt) / 1000;
      expect([
        pending.mode,
        pending.pendingAttempt,
        leadCalls(world).length,
        ended.lastOutcome,
        waitedSeconds <= 10,
      ]).toEqual(['submitting', 2, 2, { kind: 'timeout' }, true]);
    },
  );

  it(
    'error: the timer of the earlier attempt, already expired, is not reused for the new one',
    { timeout: 40000 },
    async () => {
      const world = await atReview(openSilentLead());
      await world.visitor.submit();
      await settled(world, 12000);
      const retriedAt = performance.now();
      await world.visitor.submit();
      await settled(world, 12000);
      const waitedSeconds = (performance.now() - retriedAt) / 1000;
      expect([world.controller.getState().attempt, waitedSeconds > 9, waitedSeconds <= 10]).toEqual([2, true, true]);
    },
  );
});
