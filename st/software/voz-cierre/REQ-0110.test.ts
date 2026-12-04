/**
 * Software-level test of REQ-0110 (docs/requirements/voz-cierre.md): El cierre conserva la edición manual frente a confirmaciones pendientes.
 *
 * @sdoc[REQ-0110]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's messages are scripted with their wire shape (setupComplete, toolCall,
 *   serverContent audio, goAway, a dropped socket); what Gemini decides to say is not under
 *   test.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, recovered, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0110 — the close keeps the manual edit against pending confirmations', () => {
  it('happy: with a manual conflict pending, closing voice cancels the confirmation keeping the datum', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('phone', '55 0000 0000');
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    await world.visitor.pressMic();
    expect([
      world.controller.getState().values.phone,
      world.controller.getState().pendingConflict,
      results(session),
    ]).toEqual(['55 0000 0000', null, []]);
  });

  it('error: accepting the proposal afterwards does not apply a late acceptance', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('phone', '55 0000 0000');
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    session.drop();
    await recovered(world);
    await world.visitor.decide('accept');
    expect([world.controller.getState().values.phone, results(session)]).toEqual(['55 0000 0000', []]);
  });
});
