/**
 * Software-level test of REQ-0106 (docs/requirements/voz-campos.md): Las propuestas de catálogo usan los códigos aprobados.
 *
 * @sdoc[REQ-0106]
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
import { atQuestions, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0106 — catalog proposals use the approved codes', () => {
  it('happy: an exact approved code for a project option is recognized without inferring other catalogs', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-type', 'projectType', 'other');
    await settle();
    const { values } = world.controller.getState();
    expect([values.projectType, values.industry, results(session)]).toEqual(['other', '', [['call-type', 'ok']]]);
  });

  it('error: a variant that is not approved is refused without normalizing it to another option', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    for (const [id, value] of [
      ['call-upper', 'LANDING'],
      ['call-label', 'Landing Page'],
      ['call-short', 'land'],
    ])
      session.toolCall(id, 'projectType', value);
    await settle();
    expect([world.controller.getState().values.projectType, results(session).map(([, result]) => result)]).toEqual([
      '',
      ['error', 'error', 'error'],
    ]);
  });

  it('error: a near variant such as "e-commerce" is not mapped to "ecommerce" or to "retail"', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-near', 'projectType', 'e-commerce');
    await settle();
    const { values } = world.controller.getState();
    expect([values.projectType, values.industry, results(session)]).toEqual(['', '', [['call-near', 'error']]]);
  });
});
