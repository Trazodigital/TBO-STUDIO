/**
 * Software-level test of REQ-0128 (docs/requirements/recorrido-general.md): El recorrido distingue aceptación de persistencia comercial.
 *
 * @sdoc[REQ-0128]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the visitor is told is read on the page; a claim of a completed follow-up or of a
 *   final storage would use words such as "completado", "guardado", "almacenado" or
 *   "registrado". The wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct, type World } from '../../support/product';

useProduct();

const result = (world: World) => world.page().match(/data-outcome="accepted"[^>]*>([^<]*)</)?.[1] ?? '';

describe('REQ-0128 — the journey tells acceptance apart from commercial storage', () => {
  it('happy: once the webhook confirms receipt and HTTP 202 arrives, it tells the request was accepted', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.status, world.controller.getState().mode, result(world) !== '']).toEqual([
      202,
      'accepted',
      true,
    ]);
  });

  it('error: with no evidence of final storage, it does not claim a completed follow-up', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect(/complet|guardad|almacenad|registrad/i.test(result(world))).toBe(false);
  });
});
