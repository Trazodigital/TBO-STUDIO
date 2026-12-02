/**
 * Software-level test of REQ-0202 (docs/requirements/voz-campos.md): El canal voice-session-channel devuelve una sola resolución por propuesta vigente.
 *
 * @sdoc[REQ-0202]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 * - A manual conflict is a field the visitor typed by hand before the voice proposes another
 *   value for it.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0202 — voice-session-channel answers one resolution per current proposal', () => {
  it('happy: an accepted proposal is answered ok with its id, once, on the channel', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', BRIEF.name);
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    expect(
      session.toolResponses.map((reply) =>
        reply.functionResponses.map((answer) => [answer.id, answer.name, answer.response.result]),
      ),
    ).toEqual([[['call-name', 'llenar_campo', 'ok']], [['call-phone', 'llenar_campo', 'ok']]]);
  });

  it('error: a proposal refused for a manual conflict is answered rejected only', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', 'Manual');
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    await world.visitor.decide('keep');
    await world.visitor.pressMic();
    expect([results(session), world.controller.getState().values.name]).toEqual([
      [['call-name', 'rejected']],
      'Manual',
    ]);
  });
});
