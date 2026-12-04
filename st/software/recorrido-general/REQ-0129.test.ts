/**
 * Software-level test of REQ-0129 (docs/requirements/recorrido-general.md): El recorrido mantiene la recuperación de fallos de entrega.
 *
 * @sdoc[REQ-0129]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the test waits for the client's own bound
 *   in real time.
 * - What the visitor is told after the local wait ends must not state that the request was not
 *   received or was cancelled; the wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, openSilentLead, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0129 — the journey keeps the recovery from delivery failures', () => {
  it('happy: when the attempt fails, the brief is kept as the envio branch says', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, state.values, state.lastOutcome, world.page().includes('ENVIAR SOLICITUD')]).toEqual([
      'review',
      BRIEF,
      { kind: 'failed', status: 502 },
      true,
    ]);
  });

  it(
    'error: when the local timeout runs out, it does not claim the remote delivery absent',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ processing: true }));
      await world.visitor.submit();
      const state = await settled(world, 12000);
      const told = world.page().match(/data-outcome="timeout"[^>]*>([^<]*)</)?.[1] ?? '';
      expect([state.lastOutcome, told !== '', /cancel|no (se )?(recibi|envi|lleg)/i.test(told)]).toEqual([
        { kind: 'timeout' },
        true,
        false,
      ]);
    },
  );
});
