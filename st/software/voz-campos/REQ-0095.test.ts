/**
 * Software-level test of REQ-0095 (docs/requirements/voz-campos.md): La recepción de llenar_campo no acredita su aplicación.
 *
 * @sdoc[REQ-0095]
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
import { atEmail, BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0095 — receiving llenar_campo does not prove it was applied', () => {
  it('happy: when Gemini sends an id, a field and a value, the frontend judges the proposal', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    expect([world.controller.getState().values.phone, results(session)]).toEqual([BRIEF.phone, [['call-phone', 'ok']]]);
  });

  it('error: an invalid value is not claimed as saved', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    session.toolCall('call-email', 'email', 'no es un correo');
    await settle();
    expect([world.controller.getState().values.email, results(session)]).toEqual(['', [['call-email', 'error']]]);
  });
});
