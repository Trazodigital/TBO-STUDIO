/**
 * End-to-end test of REQ-0016 (docs/requirements/sistema.md): La integración encamina la _solicitud_ aceptada al _destino comercial_.
 *
 * @sdoc[REQ-0016]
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
import { atReview, leadCalls, settled, useProduct, WEBHOOK_URL, webhookPosts } from '../support/product';

useProduct();

describe('REQ-0016 — the integration routes the accepted request to the commercial destination', () => {
  it('happy: with receipt confirmed, the configured receiver is used', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([webhookPosts(world).map((call) => call.url.startsWith(WEBHOOK_URL)), world.outside.unexpected]).toEqual([
      [true],
      [],
    ]);
  });

  it('error: with only HTTP 202 on record, no final storage is claimed', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const told = world.page().match(/data-outcome="accepted"[^>]*>([^<]*)</)?.[1] ?? '';
    expect([leadCalls(world)[0]?.status, told !== '', /complet|guardad|almacenad|registrad/i.test(told)]).toEqual([
      202,
      true,
      false,
    ]);
  });
});
