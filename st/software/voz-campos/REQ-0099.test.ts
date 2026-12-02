/**
 * Software-level test of REQ-0099 (docs/requirements/voz-campos.md): Una propuesta inválida no modifica datos.
 *
 * @sdoc[REQ-0099]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 * - A value longer than its field's limit (ADR-0016: company 120 characters) is an invalid
 *   value.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0099 — an invalid proposal changes no data', () => {
  it('happy: an unknown field or an invalid value is answered error with the same id, without any change', async () => {
    const world = open();
    const session = await world.startVoice();
    const before = world.controller.getState().values;
    session.toolCall('call-unknown', 'apellido', 'López');
    session.toolCall('call-long', 'company', 'x'.repeat(5000));
    await settle();
    expect([world.controller.getState().values, results(session)]).toEqual([
      before,
      [
        ['call-unknown', 'error'],
        ['call-long', 'error'],
      ],
    ]);
  });

  it('error: an empty name, an invalid email or a code off the catalog keep the form and the brief', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', '   ');
    session.toolCall('call-email', 'email', 'ana@example');
    session.toolCall('call-timeline', 'timeline', 'next-week');
    await settle();
    await world.visitor.review();
    expect([world.controller.getState().values, results(session).map(([, result]) => result)]).toEqual([
      BRIEF,
      ['error', 'error', 'error'],
    ]);
  });
});
