/**
 * Software-level test of REQ-0098 (docs/requirements/voz-campos.md): La sustitución de una edición manual requiere confirmación.
 *
 * @sdoc[REQ-0098]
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

describe('REQ-0098 — replacing a manual edit needs a confirmation', () => {
  it('happy: with a manual conflict, the visitor accepts and the normalized proposal is applied and answered ok', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', `  ${BRIEF.company}  `);
    await settle();
    const asked = world.page().includes('data-choice="accept"');
    await world.visitor.decide('accept');
    expect([asked, world.controller.getState().values.company, results(session)]).toEqual([
      true,
      BRIEF.company,
      [['call-company', 'ok']],
    ]);
  });

  it('error: with a manual conflict, the visitor refuses: the edit stays and it is answered rejected', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    await world.visitor.decide('keep');
    expect([world.controller.getState().values.company, results(session)]).toEqual([
      'Manual SA',
      [['call-company', 'rejected']],
    ]);
  });
});
