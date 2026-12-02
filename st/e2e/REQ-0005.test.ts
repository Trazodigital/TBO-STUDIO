/**
 * End-to-end test of REQ-0005 (docs/requirements/sistema.md): El servidor rechaza solicitudes inválidas antes de su entrega externa.
 *
 * @sdoc[REQ-0005]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A 4xx of the server cannot be provoked through the real frontend, which validates with the
 *   same catalog before sending; the brief's email is made invalid in transit, as a client
 *   that skips the browser's validation would send it (st/support/product.ts, openTampered).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, leadCalls, open, openTampered, post, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0005 — the server refuses invalid requests before the outside delivery', () => {
  it('happy: invalid data is answered 4xx without calling the webhook', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, name: '', projectType: 'next-week' });
    expect([response.status, await response.json(), world.outside.webhook.calls]).toEqual([
      400,
      { error: 'invalid_brief', fields: ['name', 'projectType'] },
      [],
    ]);
  });

  it('error: a request with a badly formed email does not cross the integration', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, world.outside.webhook.calls, state.values.email]).toEqual([
      400,
      [],
      BRIEF.email,
    ]);
  });
});
