/**
 * Software-level test of REQ-0200 (docs/requirements/envio.md): Los datos inválidos no cruzan la frontera externa.
 *
 * @sdoc[REQ-0200]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The lead-request interface is reached as any client reaches it: an HTTP POST to /api/lead
 *   from the browser's network, with the body the test gives.
 * - A 4xx of lead-submitter cannot be provoked through the real frontend, which validates with
 *   the same catalog before sending; the brief's email is made invalid in transit, as a client
 *   that skips the browser's validation would send it, and the real lead-submitter answers it
 *   (st/support/product.ts, openTampered).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, open, openTampered, post, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0200 — invalid data does not cross the outside boundary', () => {
  it('happy: when the server validates an invalid request, it does not call the webhook', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, industry: 'mining' });
    expect([response.status, world.outside.webhook.calls]).toEqual([400, []]);
  });

  it('error: when the browser tries to send an invalid request, it contacts lead-submitter only', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    await settled(world);
    expect([
      world.network.calls.map((call) => `${call.method} ${call.path} ${call.status}`),
      world.outside.webhook.calls,
      world.outside.unexpected,
    ]).toEqual([['POST /api/lead 400'], [], []]);
  });
});
