/**
 * End-to-end test of REQ-0023 (docs/requirements/sistema.md): La interfaz conserva el _brief_ cuando el envío falla.
 *
 * @sdoc[REQ-0023]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A POST that never reaches the server, or an answer that never comes back, is the browser's
 *   network holding or refusing the request (st/support/product.ts, openSilentLead; the
 *   network offline); the client's own bound runs in real time.
 * - What the visitor is told after the local wait ends must not state that the server did not
 *   receive the request; the wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, openSilentLead, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0023 — the interface keeps the brief when the send fails', () => {
  it('happy: when the attempt fails, the brief stays available', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, state.values, world.page().includes(`>${BRIEF.message}</dd>`)]).toEqual([
      'review',
      BRIEF,
      true,
    ]);
  });

  it(
    'error: when the client runs out of 10 s, it does not claim the server did not get the request',
    { timeout: 30000 },
    async () => {
      const world = await atReview(openSilentLead({ processing: true }));
      await world.visitor.submit();
      const state = await settled(world, 12000);
      const told = world.page().match(/data-outcome="timeout"[^>]*>([^<]*)</)?.[1] ?? '';
      expect([state.lastOutcome, state.values, told !== '', /no (se )?(recibi|envi|lleg)/i.test(told)]).toEqual([
        { kind: 'timeout' },
        BRIEF,
        true,
        false,
      ]);
    },
  );
});
