/**
 * Software-level test of REQ-0069 (docs/requirements/envio.md): El servidor rechaza payload inválido sin invocar webhook.
 *
 * @sdoc[REQ-0069]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The lead-request interface is reached as any client reaches it: an HTTP POST to /api/lead
 *   from the browser's network, with the body the test gives.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, post, useProduct } from '../../support/product';

useProduct();

describe('REQ-0069 — the server refuses an invalid payload without calling the webhook', () => {
  it('happy: when validation fails it answers 4xx with no outside call', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, name: '   ', budget: '50k' });
    expect([response.status, await response.json(), world.outside.webhook.calls]).toEqual([
      400,
      { error: 'invalid_brief', fields: ['name', 'budget'] },
      [],
    ]);
  });

  it('error: a payload with an invalid email is refused before the delivery', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, email: 'ana@@example.com' });
    expect([response.status, world.outside.webhook.calls]).toEqual([400, []]);
  });
});
