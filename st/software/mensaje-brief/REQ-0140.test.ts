/**
 * Software-level test of REQ-0140 (docs/requirements/mensaje-brief.md): El _visitante_ puede solicitar corrección desde el _brief_.
 *
 * @sdoc[REQ-0140]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0140 — the visitor can ask for a correction from the brief', () => {
  it('happy: asking to correct goes back to capture with the nine values kept, direct editing and a new review without repeating the other steps', async () => {
    const world = await atReview();
    await world.visitor.correct();
    const back = world.controller.getState();
    await world.visitor.type('email', 'ana.lopez@example.com');
    await world.visitor.review();
    expect([back.mode, back.values]).toEqual(['capture', BRIEF]);
    expect([world.controller.getState().mode, world.controller.getState().values]).toEqual([
      'review',
      { ...BRIEF, email: 'ana.lopez@example.com' },
    ]);
  });

  it('error: not asking to correct, the visitor can confirm without editing', async () => {
    const world = await atReview();
    const offered = world.page().includes('Corregir datos');
    await world.visitor.submit();
    expect([offered, (await settled(world)).mode]).toEqual([true, 'accepted']);
  });
});
