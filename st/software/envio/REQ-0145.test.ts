/**
 * Software-level test of REQ-0145 (docs/requirements/envio.md): El servidor valida el correo antes de entrega.
 *
 * @sdoc[REQ-0145]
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
import { BRIEF, open, post, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0145 — the server validates the email before the delivery', () => {
  it('happy: when email.trim() fails the agreed expression, it refuses with 4xx without the webhook', async () => {
    const world = open();
    const answers: unknown[] = [];
    for (const email of ['ana@localhost', ' ana lopez@example.com', 'ana@example.']) {
      const response = await post(world, '/api/lead', { ...BRIEF, email });
      answers.push([response.status, await response.json()]);
    }
    expect([answers, world.outside.webhook.calls]).toEqual([
      Array.from({ length: 3 }, () => [400, { error: 'invalid_brief', fields: ['email'] }]),
      [],
    ]);
  });

  it('error: an email of valid format is not refused for a personal domain', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, email: '  persona@gmail.com ' });
    expect([response.status, webhookPosts(world).length]).toEqual([202, 1]);
  });

  it('happy: a payload whose trimmed email is empty is rejected with 4xx, and no webhook is called', async () => {
    const world = open();
    const response = await post(world, '/api/lead', { ...BRIEF, email: '   ' });
    expect([response.status >= 400 && response.status <= 499, world.outside.webhook.calls]).toEqual([true, []]);
  });
});
