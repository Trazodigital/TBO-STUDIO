/**
 * Software-level test of REQ-0111 (docs/requirements/voz-cierre.md): Apagar voz en _captura_ no abre _revisión_.
 *
 * @sdoc[REQ-0111]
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
import { atMessage, BRIEF, open, position, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0111 — turning voice off in capture does not open the review', () => {
  it('happy: in capture, turning voice off keeps manual typing available', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    await world.visitor.type('name', BRIEF.name);
    await world.visitor.continue();
    expect([world.controller.getState().mode, position(world), world.page().includes('TU BRIEF')]).toEqual([
      'capture',
      'email',
      false,
    ]);
  });

  it('error: entering the review explicitly blocks the AI with no queue', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    await world.visitor.review();
    session.toolCall('call-late', 'company', 'En cola SA');
    await settle();
    await world.visitor.correct();
    expect([world.controller.getState().values.company, results(session)]).toEqual([BRIEF.company, []]);
  });
});
