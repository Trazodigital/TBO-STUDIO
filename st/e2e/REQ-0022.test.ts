/**
 * End-to-end test of REQ-0022 (docs/requirements/sistema.md): El navegador no entrega solicitudes directamente al webhook.
 *
 * @sdoc[REQ-0022]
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
import { atReview, openTampered, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0022 — the browser does not deliver requests straight to the webhook', () => {
  it('happy: starting the delivery, the browser contacts the own server', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect(world.network.calls.map((call) => call.path)).toEqual(['/api/lead']);
  });

  it('error: when the server refuses, the browser does not call the webhook', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    await settled(world);
    expect([world.network.calls.map((call) => call.path), world.outside.webhook.calls]).toEqual([['/api/lead'], []]);
  });
});
