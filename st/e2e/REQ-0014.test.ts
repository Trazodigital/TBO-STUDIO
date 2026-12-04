/**
 * End-to-end test of REQ-0014 (docs/requirements/sistema.md): La interfaz entrega la _solicitud_ mediante lead-submission-api.
 *
 * @sdoc[REQ-0014]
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
import { atReview, BRIEF, leadCalls, openTampered, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0014 — the interface delivers the request through lead-submission-api', () => {
  it('happy: a confirmed brief starts an attempt whose POST reaches lead-submitter', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect(leadCalls(world).map((call) => [call.method, call.path, call.status, JSON.parse(call.body)])).toEqual([
      ['POST', '/api/lead', 202, BRIEF],
    ]);
  });

  it('error: when the server refuses, the interface keeps the brief', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    const state = await settled(world);
    expect([leadCalls(world)[0]?.status, state.mode, state.values]).toEqual([400, 'review', BRIEF]);
  });
});
