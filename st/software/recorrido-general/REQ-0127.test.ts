/**
 * Software-level test of REQ-0127 (docs/requirements/recorrido-general.md): La validación integrada precede a la frontera comercial.
 *
 * @sdoc[REQ-0127]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A 4xx of lead-submitter cannot be provoked through the real frontend, which validates with
 *   the same catalog before sending; the brief's email is made invalid in transit, as a client
 *   that skips the browser's validation would send it (st/support/product.ts, openTampered).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, leadCalls, openTampered, settled, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0127 — the integrated validation comes before the commercial boundary', () => {
  it('happy: lead-submitter validates the confirmed brief before calling the webhook', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const delivered = JSON.parse(webhookPosts(world)[0]?.body ?? '{}') as Record<string, string>;
    expect([leadCalls(world)[0]?.status, delivered.email, delivered.name]).toEqual([202, BRIEF.email, BRIEF.name]);
  });

  it('error: an invalid payload does not cross that boundary', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.status, world.outside.webhook.calls]).toEqual([400, []]);
  });
});
