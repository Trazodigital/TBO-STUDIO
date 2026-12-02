/**
 * Software-level test of REQ-0065 (docs/requirements/mensaje-brief.md): La corrección del _brief_ es opcional.
 *
 * @sdoc[REQ-0065]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, leadCalls, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0065 — correcting the brief is optional', () => {
  it('happy: the visitor confirms without correcting and starts envio without any edit', async () => {
    const world = await atReview();
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, JSON.parse(leadCalls(world)[0]?.body ?? '{}')]).toEqual(['accepted', BRIEF]);
  });

  it('edge: going back to correct again and again keeps the fields between rounds', async () => {
    const world = await atReview();
    for (let round = 0; round < 3; round += 1) {
      await world.visitor.correct();
      await world.visitor.review();
    }
    expect([world.controller.getState().mode, world.controller.getState().values]).toEqual(['review', BRIEF]);
  });
});
