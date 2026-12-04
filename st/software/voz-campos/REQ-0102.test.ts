/**
 * Software-level test of REQ-0102 (docs/requirements/voz-campos.md): El fallo de voz conserva los datos ya aplicados.
 *
 * @sdoc[REQ-0102]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, leadCalls, open, recovered, released, settle, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0102 — a voice failure keeps the data already applied', () => {
  it('happy: when the WSS drops or voice is turned off, the resources close and the data stays', async () => {
    const dropped = open();
    const session = await dropped.startVoice();
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    session.drop();
    await recovered(dropped);
    const turnedOff = open();
    const other = await turnedOff.startVoice();
    other.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    await turnedOff.visitor.pressMic();
    expect([dropped, turnedOff].map((world) => [world.controller.getState().values.company, released(world)])).toEqual([
      [BRIEF.company, true],
      [BRIEF.company, true],
    ]);
    expect([session.closed, other.closed]).toEqual([true, true]);
  });

  it('error: with only part of the conversation saved, the visitor finishes by hand', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    session.drop();
    await recovered(world);
    await world.visitor.type('phone', BRIEF.phone);
    await world.visitor.type('company', BRIEF.company);
    await world.visitor.continue();
    await world.visitor.fillEmail();
    await world.visitor.answerQuestions();
    await world.visitor.type('message', BRIEF.message);
    await world.visitor.review();
    await world.visitor.submit();
    expect([(await settled(world)).mode, JSON.parse(leadCalls(world)[0]?.body ?? '{}')]).toEqual(['accepted', BRIEF]);
  });
});
