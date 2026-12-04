/**
 * Software-level test of REQ-0107 (docs/requirements/voz-campos.md): El cierre cancela la confirmación de _conflicto manual_.
 *
 * @sdoc[REQ-0107]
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
import { atMessage, BRIEF, open, results, settle, useProduct, type World } from '../../support/product';

useProduct();

/** A visitor with a voice proposal waiting for the decision on a field typed by hand. */
async function waiting(world: World = open()) {
  const session = await world.startVoice();
  await world.visitor.type('company', 'Manual SA');
  session.toolCall('call-company', 'company', BRIEF.company);
  await settle();
  return session;
}

describe('REQ-0107 — the close cancels the manual conflict confirmation', () => {
  it('happy: when voice is turned off or the review starts, the manual datum stays and the proposal is cancelled', async () => {
    const off = open();
    await waiting(off);
    await off.visitor.pressMic();
    const review = await atMessage();
    await waiting(review);
    await review.visitor.review();
    expect(
      [off, review].map((world) => [
        world.controller.getState().values.company,
        world.controller.getState().pendingConflict,
        world.page().includes('data-choice'),
      ]),
    ).toEqual([
      ['Manual SA', null, false],
      ['Manual SA', null, false],
    ]);
  });

  it('error: accepting after the close does not bring the proposal back', async () => {
    const world = open();
    const session = await waiting(world);
    await world.visitor.pressMic();
    await world.visitor.decide('accept');
    expect([world.controller.getState().values.company, results(session)]).toEqual(['Manual SA', []]);
  });
});
