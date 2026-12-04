/**
 * Software-level test of REQ-0132 (docs/requirements/recorrido-general.md): Las propuestas de voz reciben resolución en el mismo canal vigente.
 *
 * @sdoc[REQ-0132]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0132 — voice proposals are resolved on the same current channel', () => {
  it('happy: when Gemini sends llenar_campo, the frontend applies the rules and answers toolResponse', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', `  ${BRIEF.company}  `);
    await settle();
    expect([world.controller.getState().values.company, session.toolResponses]).toEqual([
      BRIEF.company,
      [{ functionResponses: [{ id: 'call-company', name: 'llenar_campo', response: { result: 'ok' } }] }],
    ]);
  });

  it('error: a proposal not accepted changes neither the form nor the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    session.toolCall('call-email', 'email', 'ana@');
    await settle();
    await world.visitor.review();
    expect([results(session), world.controller.getState().values]).toEqual([[['call-email', 'error']], BRIEF]);
  });
});
