/**
 * Software-level test of REQ-0136 (docs/requirements/correo.md): El _visitante_ confirma expresamente su correo.
 *
 * @sdoc[REQ-0136]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0136 — the visitor confirms the email explicitly', () => {
  it('happy: Continuar with a valid email activates projectType', async () => {
    const world = await atEmail();
    await world.visitor.type('email', BRIEF.email);
    await world.visitor.continue();
    expect([world.controller.getState().step, world.controller.getState().questionIndex]).toEqual(['question', 0]);
  });

  it('error: only typing it does not move on', async () => {
    const world = await atEmail();
    await world.visitor.type('email', BRIEF.email);
    expect([world.controller.getState().step, world.page().includes('data-field="projectType"')]).toEqual([
      'email',
      false,
    ]);
  });
});
