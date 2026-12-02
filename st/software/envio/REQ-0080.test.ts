/**
 * Software-level test of REQ-0080 (docs/requirements/envio.md): La respuesta del webhook se interpreta como resultado de la llamada.
 *
 * @sdoc[REQ-0080]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The lead-request interface is reached as any client reaches it: an HTTP POST to /api/lead
 *   from the browser's network, with the body the test gives.
 * - The webhook "still processing" past the upstream wait is the fake lead webhook never
 *   answering; the test waits for lead-submitter's own bound in real time.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, post, useProduct } from '../../support/product';

useProduct();

describe('REQ-0080 — the webhook answer is read as the result of the call', () => {
  it('happy: a 5xx received during the upstream call is processed as an HTTP return', async () => {
    const world = open();
    world.outside.webhook.script = 'server-error';
    const response = await post(world, '/api/lead', BRIEF);
    await world.outside.flushBackground();
    const error = world.outside.lokiLines().at(-1);
    expect([response.status, await response.json(), error?.outcome, error?.upstream_status]).toEqual([
      502,
      { error: 'delivery_failed' },
      'delivery_failed',
      500,
    ]);
  });

  it(
    'error: when the upstream wait runs out, a local timeout is processed, not an HTTP callback',
    { timeout: 20000 },
    async () => {
      const world = open();
      world.outside.webhook.script = 'silent';
      const response = await post(world, '/api/lead', BRIEF);
      await world.outside.flushBackground();
      const error = world.outside.lokiLines().at(-1);
      expect([response.status, await response.json(), error?.outcome, error?.upstream_status]).toEqual([
        504,
        { error: 'delivery_timeout' },
        'delivery_timeout',
        undefined,
      ]);
    },
  );
});
