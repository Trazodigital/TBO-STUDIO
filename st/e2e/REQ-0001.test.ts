/**
 * End-to-end test of REQ-0001 (docs/requirements/sistema.md): El _visitante_ decide cuándo confirmar su _solicitud_.
 *
 * @sdoc[REQ-0001]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "A long time" is 60 s, well beyond the client's bounds (9.5 s for a lead attempt, 15 s for a
 *   voice start); it passes on fake timers (st/support/product.ts, fastForward), which drive every
 *   timer and clock of the page. The one timer they do not reach, the lead attempt's
 *   AbortSignal.timeout, exists only once an attempt has started, which is what is checked here.
 */
import { describe, expect, it } from 'vitest';
import { atReview, fastForward, leadCalls, pause, settled, useProduct, webhookPosts } from '../support/product';

useProduct();

describe('REQ-0001 — the visitor decides when to confirm the request', () => {
  it('happy: pressing ENVIAR SOLICITUD on the visible brief starts a confirmed attempt', async () => {
    const world = await atReview();
    const shown = world.page().includes('ENVIAR SOLICITUD');
    await world.visitor.submit();
    const state = await settled(world);
    expect([shown, leadCalls(world).length, webhookPosts(world).length, state.mode]).toEqual([true, 1, 1, 'accepted']);
  });

  it('error: without the confirmation, no delivery starts', async () => {
    const world = await atReview();
    await pause(500);
    expect([
      world.network.calls.filter((call) => call.path === '/api/lead'),
      world.outside.webhook.calls,
      world.controller.getState().mode,
    ]).toEqual([[], [], 'review']);
  });

  it('error: the brief left open for a long time (60 s) without confirming still starts no delivery', async () => {
    const world = await atReview();
    await fastForward(60_000);
    expect([leadCalls(world), world.outside.webhook.calls, world.controller.getState().mode]).toEqual([
      [],
      [],
      'review',
    ]);
  });
});
