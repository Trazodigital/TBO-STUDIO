/**
 * Software-level test of REQ-0139 (docs/requirements/preguntas-proyecto.md): La interfaz muestra etiquetas humanas de opciones confirmadas.
 *
 * @sdoc[REQ-0139]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, useProduct } from '../../support/product';

useProduct();

describe('REQ-0139 — the interface shows the human labels of confirmed options', () => {
  it('happy: a chosen option is stacked with its label, not its code', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'ecommerce');
    const page = world.page();
    expect([page.includes('>E-commerce</span>'), page.includes('>ecommerce</span>')]).toEqual([true, false]);
  });

  it('error: a skipped optional question adds no compact row', async () => {
    const world = await atQuestions();
    await world.visitor.skip();
    await world.visitor.choose('budget', 'lt10k');
    const page = world.page();
    expect([page.includes('Tipo de proyecto'), page.includes('>Menos de $10,000 MXN</span>')]).toEqual([false, true]);
  });
});
