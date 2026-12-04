/**
 * Software-level test of REQ-0074 (docs/requirements/envio.md): La aceptación requiere confirmación de recepción por la integración.
 *
 * @sdoc[REQ-0074]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The webhook answering "HTTP 2xx, even without a body" is the fake lead webhook answering
 *   204 with no body, in place of its usual receipt (st/support/product.ts, webhookAnswers).
 * - An unreachable webhook is one whose connection is refused: the webhook's fetch rejecting with
 *   a TypeError, as Node's fetch does (webhookAnswers throwing).
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct, webhookAnswers, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0074 — acceptance requires the integration to confirm receipt', () => {
  it('happy: when the webhook answers HTTP 2xx, even without a body, lead-submitter answers 202 Accepted without asking for more proof', async () => {
    const world = await atReview();
    webhookAnswers(world, () => new Response(null, { status: 204 }));
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, leadCalls(world)[0]?.answer, state.mode, webhookPosts(world).length]).toEqual([
      202,
      { status: 'accepted' },
      'accepted',
      1,
    ]);
  });

  it('error: when the webhook fails, no commercial acceptance is answered for that attempt', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, state.mode, world.page().includes('data-outcome="accepted"')]).toEqual([
      502,
      'review',
      false,
    ]);
  });

  it('error: an unreachable webhook gives no acceptance for that attempt', async () => {
    const world = await atReview();
    webhookAnswers(world, () => {
      throw new TypeError('fetch failed: connect ECONNREFUSED');
    });
    await world.visitor.submit();
    const state = await settled(world);
    expect([
      webhookPosts(world).length,
      leadCalls(world)[0]?.status,
      state.mode,
      world.page().includes('data-outcome="accepted"'),
    ]).toEqual([1, 502, 'review', false]);
  });
});
