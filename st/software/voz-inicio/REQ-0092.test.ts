/**
 * Software-level test of REQ-0092 (docs/requirements/voz-inicio.md): El fallo de inicio cancela confirmaciones pendientes.
 *
 * @sdoc[REQ-0092]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, recovered, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0092 — a start failure cancels pending confirmations', () => {
  it('happy: with a manual conflict pending, a close by failure keeps the manual datum and cancels the confirmation', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    session.drop();
    const state = await recovered(world);
    expect([state.values.company, state.pendingConflict, world.page().includes('data-choice')]).toEqual([
      'Manual SA',
      null,
      false,
    ]);
  });

  it('error: a late acceptance is not applied', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    session.drop();
    await recovered(world);
    await world.visitor.decide('accept');
    expect([world.controller.getState().values.company, results(session)]).toEqual(['Manual SA', []]);
  });
});
