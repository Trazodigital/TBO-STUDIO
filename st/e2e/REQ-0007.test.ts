/**
 * End-to-end test of REQ-0007 (docs/requirements/sistema.md): El producto encamina solicitudes al _destino comercial_ configurado.
 *
 * @sdoc[REQ-0007]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the visitor is told is read on the page; a claim of a final storage or a completed
 *   follow-up would use words such as "completado", "guardado", "almacenado" or "registrado".
 *   The wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, settled, useProduct, WEBHOOK_URL, webhookPosts } from '../support/product';

useProduct();

describe('REQ-0007 — the product routes requests to the configured commercial destination', () => {
  it('happy: a valid request accepted by the integration goes to the configured receiver', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const [delivery] = webhookPosts(world);
    expect([delivery?.url.startsWith(WEBHOOK_URL), JSON.parse(delivery?.body ?? '{}').email]).toEqual([
      true,
      BRIEF.email,
    ]);
  });

  it('error: when the integration refuses, no commercial receipt is claimed', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([
      state.mode,
      world.page().includes('data-outcome="accepted"'),
      /complet|guardad|almacenad|registrad/i.test(world.page()),
    ]).toEqual(['review', false, false]);
  });
});
