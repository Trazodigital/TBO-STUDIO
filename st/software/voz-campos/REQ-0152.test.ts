/**
 * Software-level test of REQ-0152 (docs/requirements/voz-campos.md): El _visitante_ puede rechazar una sustitución por voz.
 *
 * @sdoc[REQ-0152]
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

describe('REQ-0152 — the visitor can turn down a replacement by voice', () => {
  it('happy: with a manual conflict, turning the proposal down keeps the earlier datum', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', 'Ana');
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    await world.visitor.decide('keep');
    expect([world.controller.getState().values.name, world.controller.getState().pendingConflict]).toEqual([
      'Ana',
      null,
    ]);
  });

  it('error: with voice already closed, a late decision changes nothing', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', 'Ana');
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    await world.visitor.pressMic();
    const closed = world.controller.getState();
    await world.visitor.decide('keep');
    await world.visitor.decide('accept');
    expect([world.controller.getState(), results(session)]).toEqual([closed, []]);
  });
});
