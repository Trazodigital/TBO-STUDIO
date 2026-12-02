/**
 * Software-level test of REQ-0049 (docs/requirements/preguntas-proyecto.md): Las filas compactas conservan el valor completo.
 *
 * @sdoc[REQ-0049]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, useProduct } from '../../support/product';

useProduct();

const rowStyle = (page: string, label: string) => {
  const end = page.indexOf(`>${label}</span>`);
  return end < 0 ? '' : page.slice(page.lastIndexOf('<span', end), end);
};

describe('REQ-0049 — the compact rows keep the whole value', () => {
  it('happy: a confirmed answer above the active question shows its human label with an ellipsis at 55 %', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'redesign');
    const style = rowStyle(world.page(), 'Rediseño / Migración');
    expect([style.includes('max-width:55%'), style.includes('text-overflow:ellipsis')]).toEqual([true, true]);
  });

  it('edge: with a long label, the stored code is not cut', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'automation');
    await world.visitor.choose('budget', 'lt10k');
    await world.visitor.choose('timeline', 'urgent');
    const style = rowStyle(world.page(), 'Urgente (menos de 1 mes)');
    expect([world.controller.getState().values.timeline, style.includes('max-width:55%')]).toEqual(['urgent', true]);
  });
});
