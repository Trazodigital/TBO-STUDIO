/**
 * Software-level test of REQ-0070 (docs/requirements/envio.md): Corregir datos tras rechazo exige nueva _revisión_.
 *
 * @sdoc[REQ-0070]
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
import { atReview, leadCalls, openTampered, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0070 — correcting the data after a refusal requires a new review', () => {
  it('happy: with the brief refused by a 4xx, the visitor corrects in capture and must review before confirming', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    await settled(world);
    const offered = world.page().includes('ENVIAR SOLICITUD');
    await world.visitor.submit();
    await world.visitor.correct();
    await world.visitor.type('email', 'ana.lopez@example.com');
    await world.visitor.submit();
    const beforeReview = leadCalls(world).length;
    await world.visitor.review();
    await world.visitor.submit();
    await settled(world);
    expect([offered, beforeReview, leadCalls(world).length]).toEqual([false, 1, 2]);
  });

  it('error: after a technical failure, retrying without changing the data reuses the reviewed brief', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    await settled(world);
    world.outside.webhook.script = 'receipt';
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, leadCalls(world).map((call) => call.body)]).toEqual([
      'accepted',
      [leadCalls(world)[0]?.body, leadCalls(world)[0]?.body],
    ]);
  });
});
