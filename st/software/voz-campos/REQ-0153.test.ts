/**
 * Software-level test of REQ-0153 (docs/requirements/voz-campos.md): La interfaz normaliza texto aceptado por voz.
 *
 * @sdoc[REQ-0153]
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
import { BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0153 — the interface normalizes text accepted by voice', () => {
  it('happy: a valid text with no manual conflict is stored trimmed before it is shown', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-company', 'company', `\t  ${BRIEF.company}  `);
    await settle();
    const page = world.page();
    expect([
      world.controller.getState().values.company,
      page.includes(`value="${BRIEF.company}"`),
      page.includes(`value="  ${BRIEF.company}`),
    ]).toEqual([BRIEF.company, true, false]);
  });

  it('error: a name text of spaces only is refused', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', '     ');
    await settle();
    expect([world.controller.getState().values.name, results(session)]).toEqual(['', [['call-name', 'error']]]);
  });

  it('error: a voice name that is an empty string is rejected', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', '');
    await settle();
    expect([world.controller.getState().values.name, results(session)]).toEqual(['', [['call-name', 'error']]]);
  });
});
