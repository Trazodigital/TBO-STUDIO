/**
 * Software-level test of REQ-0115 (docs/requirements/voz-cierre.md): Los eventos tardíos tras cierre no producen efectos.
 *
 * @sdoc[REQ-0115]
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
import { ASSISTANT_AUDIO, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0115 — late events after the close have no effect', () => {
  it('happy: late audio or llenar_campo after voice closed is discarded without playing, changing or queuing', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.pressMic();
    const closed = world.controller.getState();
    session.speak(ASSISTANT_AUDIO);
    session.toolCall('call-late', 'company', 'Tarde SA');
    await settle();
    expect([world.audio.played, world.controller.getState(), results(session)]).toEqual([0, closed, []]);
  });

  it('error: with a new channel open, the old call is not answered through it', async () => {
    const world = open();
    const old = await world.startVoice();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    old.toolCall('call-late', 'company', 'Tarde SA');
    old.speak(ASSISTANT_AUDIO);
    await settle();
    expect([
      next.toolResponses,
      old.toolResponses,
      world.audio.played,
      world.controller.getState().values.company,
    ]).toEqual([[], [], 0, '']);
  });
});
