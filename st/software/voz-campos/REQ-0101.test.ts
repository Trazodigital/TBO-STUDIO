/**
 * Software-level test of REQ-0101 (docs/requirements/voz-campos.md): La confirmación revalida la vigencia antes de aplicar.
 *
 * @sdoc[REQ-0101]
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
import { atMessage, BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0101 — the confirmation checks currency again before applying', () => {
  it('happy: accepting a pending conflict while capture and the session are current lets the proposal apply', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('phone', '55 0000 0000');
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    await world.visitor.decide('accept');
    expect([world.controller.getState().values.phone, results(session)]).toEqual([BRIEF.phone, [['call-phone', 'ok']]]);
  });

  it('error: when the review began before accepting, the brief is not changed', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    await world.visitor.type('message', 'Mensaje manual');
    session.toolCall('call-message', 'message', 'Mensaje por voz');
    await settle();
    await world.visitor.review();
    await world.visitor.decide('accept');
    expect([
      world.controller.getState().values.message,
      results(session),
      world.page().includes('>Mensaje manual</dd>'),
    ]).toEqual(['Mensaje manual', [], true]);
  });
});
