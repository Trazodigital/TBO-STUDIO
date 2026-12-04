/**
 * Software-level test of REQ-0159 (docs/requirements/recorrido-general.md): El _visitante_ controla el paso de _revisión_ a entrega.
 *
 * @sdoc[REQ-0159]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "Only talking to the assistant" is the visitor's audio and the assistant's calls on the
 *   voice channel, including a call to a function other than llenar_campo.
 */
import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_AUDIO,
  atMessage,
  atReview,
  leadCalls,
  settle,
  settled,
  useProduct,
  webhookPosts,
} from '../../support/product';

useProduct();

describe('REQ-0159 — the visitor controls the step from review to delivery', () => {
  it('happy: confirming the send on the visible brief starts an explicit delivery', async () => {
    const world = await atReview();
    const before = leadCalls(world).length;
    await world.visitor.submit();
    await settled(world);
    expect([before, leadCalls(world).length, webhookPosts(world).length]).toEqual([0, 1, 1]);
  });

  it('error: only talking to the assistant does not authorize the delivery', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    world.audio.speak();
    session.speak(ASSISTANT_AUDIO);
    session.toolCall('call-message', 'message', 'Enviar ya, por favor');
    session.receive({ toolCall: { functionCalls: [{ id: 'call-send', name: 'enviar_solicitud', args: {} }] } });
    await settle();
    expect([leadCalls(world), webhookPosts(world), world.controller.getState().mode]).toEqual([[], [], 'voice-active']);
  });
});
