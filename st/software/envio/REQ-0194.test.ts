/**
 * Software-level test of REQ-0194 (docs/requirements/envio.md): El cliente entrega el _brief_ al servidor propio.
 *
 * @sdoc[REQ-0194]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A 4xx of lead-submitter cannot be provoked through the real frontend, which validates with
 *   the same catalog before sending; the brief's email is made invalid in transit, as a client
 *   that skips the browser's validation would send it, and the real lead-submitter answers it
 *   (st/support/product.ts, openTampered).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, openTampered, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0194 — the client delivers the brief to its own server', () => {
  it('happy: an attempt for the confirmed brief POSTs it to the lead-submission-api', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect(world.network.calls.map((call) => [call.method, call.path, JSON.parse(call.body)])).toEqual([
      ['POST', '/api/lead', BRIEF],
    ]);
  });

  it('error: when the server answers 4xx, the brief is kept to correct', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.lastOutcome, state.values, world.page().includes('Corregir datos')]).toEqual([
      { kind: 'rejected', fields: ['email'] },
      BRIEF,
      true,
    ]);
  });
});
