/**
 * Software-level test of REQ-0050 (docs/requirements/preguntas-proyecto.md): Omitir una pregunta conserva su valor vacío.
 *
 * @sdoc[REQ-0050]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0050 — skipping a question keeps its value empty', () => {
  it('happy: Prefiero no decir / Siguiente stores an empty string without adding a compact row', async () => {
    const world = await atQuestions();
    const offered = world.page().includes('Prefiero no decir / Siguiente');
    await world.visitor.skip();
    expect([
      offered,
      world.controller.getState().values.projectType,
      position(world),
      world.page().includes('Tipo de proyecto'),
    ]).toEqual([true, '', 1, false]);
  });

  it('error: with other answers already given, skipping keeps them intact', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'ecommerce');
    await world.visitor.choose('budget', '20to30k');
    await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([values.projectType, values.budget, values.timeline, values.email]).toEqual([
      'ecommerce',
      '20to30k',
      '',
      BRIEF.email,
    ]);
  });
});
