/**
 * Software-level test of REQ-0062 (docs/requirements/mensaje-brief.md): Editar datos no abre _revisión_ por sí solo.
 *
 * @sdoc[REQ-0062]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0062 — editing the data does not open the review by itself', () => {
  it('happy: in the restored capture, changing a field stays in capture', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('phone', '+52 55 0000 1111');
    await world.visitor.choose('timeline', 'flexible');
    expect([world.controller.getState().mode, world.page().includes('TU BRIEF')]).toEqual(['capture', false]);
  });

  it('edge: clearing an error does not open the brief without asking to review', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('name', '');
    await world.visitor.review();
    await world.visitor.type('name', BRIEF.name);
    const { mode, errors } = world.controller.getState();
    expect([mode, errors, world.page().includes('TU BRIEF')]).toEqual(['capture', {}, false]);
  });
});
