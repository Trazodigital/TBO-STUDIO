/**
 * Software-level test of REQ-0134 (docs/requirements/contacto.md): El _visitante_ puede corregir un nombre rechazado.
 *
 * @sdoc[REQ-0134]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0134 — the visitor can correct a refused name', () => {
  it('happy: from an empty name, editing it and running Continuar with a valid name opens the email', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    await world.visitor.type('name', BRIEF.name);
    await world.visitor.continue();
    expect([world.controller.getState().step, world.page().includes('name="email"')]).toEqual(['email', true]);
  });

  it('error: only editing it, without Continuar, stays on contact', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    await world.visitor.type('name', BRIEF.name);
    expect([world.controller.getState().step, world.page().includes('name="name"')]).toEqual(['contact', true]);
  });
});
