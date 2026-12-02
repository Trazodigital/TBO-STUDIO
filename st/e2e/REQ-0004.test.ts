/**
 * End-to-end test of REQ-0004 (docs/requirements/sistema.md): La _sesión de voz_ intercambia propuestas de campos con el navegador.
 *
 * @sdoc[REQ-0004]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's proposals are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to propose is not under test.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../support/product';

useProduct();

describe('REQ-0004 — the voice session exchanges field proposals with the browser', () => {
  it('happy: when the assistant proposes a field, the browser receives llenar_campo', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    expect([
      world.controller.getState().values.name,
      session.toolResponses.map((reply) => reply.functionResponses[0]?.name),
    ]).toEqual([BRIEF.name, ['llenar_campo']]);
  });

  it('error: an unknown field leaves the state untouched', async () => {
    const world = open();
    const session = await world.startVoice();
    const before = world.controller.getState().values;
    session.toolCall('call-unknown', 'apellido', 'López');
    await settle();
    expect([world.controller.getState().values, results(session)]).toEqual([before, [['call-unknown', 'error']]]);
  });

  it('error: a llenar_campo with an empty field name leaves every form value unchanged', async () => {
    const world = open();
    const session = await world.startVoice();
    const before = world.controller.getState().values;
    session.toolCall('call-empty', '', 'López');
    await settle();
    expect([world.controller.getState().values, results(session)]).toEqual([before, [['call-empty', 'error']]]);
  });
});
