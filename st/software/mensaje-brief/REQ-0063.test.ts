/**
 * Software-level test of REQ-0063 (docs/requirements/mensaje-brief.md): La _revisión_ posterior conserva la normalización acordada.
 *
 * @sdoc[REQ-0063]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0063 — the later review keeps the agreed normalization', () => {
  it('happy: with the required fields valid, review stores name.trim(), email.trim() and message.trim()', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('name', `  ${BRIEF.name}  `);
    await world.visitor.type('email', `  ${BRIEF.email} `);
    await world.visitor.type('message', `  ${BRIEF.message}  `);
    await world.visitor.review();
    const { mode, values } = world.controller.getState();
    expect([mode, values.name, values.email, values.message]).toEqual([
      'review',
      BRIEF.name,
      BRIEF.email,
      BRIEF.message,
    ]);
  });

  it('error: with earlier optional answers, it does not lose them', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('name', ` ${BRIEF.name} `);
    await world.visitor.review();
    expect(world.controller.getState().values).toEqual(BRIEF);
  });
});
