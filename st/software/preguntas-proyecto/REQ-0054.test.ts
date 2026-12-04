/**
 * Software-level test of REQ-0054 (docs/requirements/preguntas-proyecto.md): Una actualización externa fuera de catálogo no muta datos.
 *
 * @sdoc[REQ-0054]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0054 — an outside update off the catalog changes no data', () => {
  it('happy: a llenar_campo with a code foreign to the catalog is answered error, correlated, and not applied', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-foreign', 'budget', '50k');
    session.toolCall('call-foreign-type', 'projectType', 'retail');
    await settle();
    const { values } = world.controller.getState();
    expect([values.budget, values.projectType, results(session)]).toEqual([
      '',
      '',
      [
        ['call-foreign', 'error'],
        ['call-foreign-type', 'error'],
      ],
    ]);
  });

  it('edge: an off-catalog proposal received after the channel closed is discarded without an answer', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    await world.visitor.pressMic();
    const closed = world.controller.getState();
    session.toolCall('call-late', 'projectType', 'website');
    await settle();
    expect([world.controller.getState(), results(session)]).toEqual([closed, []]);
  });
});
