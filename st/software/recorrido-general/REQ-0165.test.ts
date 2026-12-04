/**
 * Software-level test of REQ-0165 (docs/requirements/recorrido-general.md): La aceptación integrada no promete persistencia final.
 *
 * @sdoc[REQ-0165]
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

const told = (world: World) => world.page().match(/data-outcome="accepted"[^>]*>([^<]*)</)?.[1] ?? '';

describe('REQ-0165 — the integrated acceptance promises no final storage', () => {
  it('happy: with HTTP 202 received, the confirmation tells of the acceptance without claiming a completed follow-up', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([told(world) !== '', /complet|guardad|almacenad|registrad/i.test(told(world))]).toEqual([true, false]);
  });

  it('error: with no evidence from the final receiver, no storage is invented', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    expect([leadCalls(world)[0]?.answer, world.controller.getState().lastOutcome]).toEqual([
      { status: 'accepted' },
      { kind: 'accepted' },
    ]);
  });
});
