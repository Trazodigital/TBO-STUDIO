/**
 * Software-level test of REQ-0163 (docs/requirements/recorrido-general.md): La entrega integrada valida en el servidor propio.
 *
 * @sdoc[REQ-0163]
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
import {
  atReview,
  BRIEF,
  leadCalls,
  open,
  openTampered,
  settled,
  useProduct,
  webhookPosts,
} from '../../support/product';

useProduct();

describe('REQ-0163 — the integrated delivery validates on the own server', () => {
  it("happy: when the POST arrives, it is accepted (202) and passed on with the phone's spreadsheet formula neutralized", async () => {
    const world = await atReview(open(), { ...BRIEF, phone: '=1+1' });
    await world.visitor.submit();
    await settled(world);
    const delivered = JSON.parse(webhookPosts(world)[0]?.body ?? '{}') as Record<string, string>;
    expect([leadCalls(world)[0]?.status, delivered.phone, delivered.name]).toEqual([202, "'=1+1", BRIEF.name]);
  });

  it('error: an invalid payload does not call the webhook', async () => {
    const world = await atReview(openTampered());
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.answer, world.outside.webhook.calls]).toEqual([
      { error: 'invalid_brief', fields: ['email'] },
      [],
    ]);
  });
});
