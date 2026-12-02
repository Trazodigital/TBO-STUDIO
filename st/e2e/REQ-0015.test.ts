/**
 * End-to-end test of REQ-0015 (docs/requirements/sistema.md): La entrega externa usa lead-destination después de validar.
 *
 * @sdoc[REQ-0015]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, post, useProduct, webhookPosts } from '../support/product';

useProduct();

describe('REQ-0015 — the outside delivery uses lead-destination after validating', () => {
  it('happy: a valid request processed by the server calls the webhook through lead-destination', async () => {
    const world = open();
    const response = await post(world, '/api/lead', BRIEF);
    expect([
      response.status,
      webhookPosts(world).length,
      JSON.parse(webhookPosts(world)[0]?.body ?? '{}').name,
    ]).toEqual([202, 1, BRIEF.name]);
  });

  it('error: an invalid request does not call lead-destination', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, email: 'ana@' });
    expect([response.status, world.outside.webhook.calls]).toEqual([400, []]);
  });
});
