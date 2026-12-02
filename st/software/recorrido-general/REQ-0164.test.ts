/**
 * Software-level test of REQ-0164 (docs/requirements/recorrido-general.md): La integración devuelve recepción al servidor propio.
 *
 * @sdoc[REQ-0164]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The webhook answering "HTTP 2xx, even without a body" is the fake lead webhook answering
 *   204 with no body (st/support/product.ts, webhookAnswers).
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct, webhookAnswers } from '../../support/product';

useProduct();

describe('REQ-0164 — the integration gives receipt back to the own server', () => {
  it('happy: when the webhook answers HTTP 2xx, even without a body, lead-submitter takes receipt as confirmed and answers 202 Accepted', async () => {
    const world = await atReview();
    webhookAnswers(world, () => new Response(null, { status: 204 }));
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, state.mode]).toEqual([202, 'accepted']);
  });

  it('error: when the webhook fails, no acceptance is credited', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, state.mode, state.lastOutcome]).toEqual([
      502,
      'review',
      { kind: 'failed', status: 502 },
    ]);
  });
});
