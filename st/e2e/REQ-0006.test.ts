/**
 * End-to-end test of REQ-0006 (docs/requirements/sistema.md): La integración comunica el resultado de recepción al servidor.
 *
 * @sdoc[REQ-0006]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The webhook answering "HTTP 2xx, even without a body" is the fake lead webhook answering
 *   204 with no body (st/support/product.ts, webhookAnswers); a 5xx is its HTTP 500.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct, webhookAnswers } from '../support/product';

useProduct();

describe('REQ-0006 — the integration reports the receipt result to the server', () => {
  it('happy: a 2xx with no body is taken as confirmed receipt with no further proof', async () => {
    const world = await atReview();
    webhookAnswers(world, () => new Response(null, { status: 204 }));
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.status, leadCalls(world)[0]?.answer]).toEqual([202, { status: 'accepted' }]);
  });

  it('error: a 5xx of the webhook reaches the server as a failure', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.status, leadCalls(world)[0]?.answer]).toEqual([502, { error: 'delivery_failed' }]);
  });
});
