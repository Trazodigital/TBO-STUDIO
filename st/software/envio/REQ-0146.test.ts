/**
 * Software-level test of REQ-0146 (docs/requirements/envio.md): El resultado de recepción externo condiciona la respuesta del servidor.
 *
 * @sdoc[REQ-0146]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The lead-request interface is reached as any client reaches it: an HTTP POST to /api/lead
 *   from the browser's network, with the body the test gives.
 * - The webhook answering "HTTP 2xx, even without a body" is the fake lead webhook answering
 *   200 with no body and no content type (st/support/product.ts, webhookAnswers).
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, post, useProduct, webhookAnswers } from '../../support/product';

useProduct();

describe('REQ-0146 — the outside receipt decides the server answer', () => {
  it('happy: a 2xx of the webhook, even without a body, confirms receipt and lets it answer 202 Accepted', async () => {
    const world = open();
    webhookAnswers(world, () => new Response(null, { status: 200 }));
    const response = await post(world, '/api/lead', BRIEF);
    expect([response.status, await response.json(), world.outside.webhook.calls.length]).toEqual([
      202,
      { status: 'accepted' },
      1,
    ]);
  });

  it('error: a 5xx of the webhook is handled as a failed delivery', async () => {
    const world = open();
    world.outside.webhook.script = 'server-error';
    const response = await post(world, '/api/lead', BRIEF);
    expect([response.status, await response.json()]).toEqual([502, { error: 'delivery_failed' }]);
  });
});
