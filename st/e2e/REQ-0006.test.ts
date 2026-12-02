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
 * - The 2xx boundary is tried with the webhook answering 299 and 300 with no body, and the 5xx
 *   range with 503 and 599 (webhookAnswers).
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

  /** The server's answer to the browser when the webhook answers `status` with no body. */
  async function serverAnswerTo(status: number) {
    const world = await atReview();
    webhookAnswers(world, () => new Response(null, { status }));
    await world.visitor.submit();
    await settled(world);
    return [leadCalls(world)[0]?.status, leadCalls(world)[0]?.answer];
  }

  it('happy: HTTP 299 counts as confirmed receipt', async () => {
    expect(await serverAnswerTo(299)).toEqual([202, { status: 'accepted' }]);
  });

  it('error: HTTP 300 does not count as confirmed receipt', async () => {
    expect(await serverAnswerTo(300)).toEqual([502, { error: 'delivery_failed' }]);
  });

  it('error: a webhook reply of HTTP 503 or 599 reaches the server as a failure', async () => {
    expect([await serverAnswerTo(503), await serverAnswerTo(599)]).toEqual([
      [502, { error: 'delivery_failed' }],
      [502, { error: 'delivery_failed' }],
    ]);
  });
});
