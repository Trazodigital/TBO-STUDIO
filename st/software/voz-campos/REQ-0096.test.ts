/**
 * Software-level test of REQ-0096 (docs/requirements/voz-campos.md): Cada propuesta obtiene una sola resolución vigente.
 *
 * @sdoc[REQ-0096]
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

describe('REQ-0096 — each proposal gets one current resolution', () => {
  it('happy: an accepted proposal is answered ok with its id', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    expect(results(session)).toEqual([['call-company', 'ok']]);
  });

  it('error: a proposal refused for a manual conflict is answered rejected, never ok and error as well', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    await world.visitor.decide('keep');
    await world.visitor.decide('accept');
    await settle();
    expect(results(session)).toEqual([['call-company', 'rejected']]);
  });
});
