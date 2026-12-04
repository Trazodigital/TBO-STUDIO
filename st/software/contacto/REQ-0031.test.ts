/**
 * Software-level test of REQ-0031 (docs/requirements/contacto.md): Continuar rechaza un nombre vacío tras trim().
 *
 * @sdoc[REQ-0031]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0031 — Continuar refuses a name empty after trim()', () => {
  it('happy: Continuar with an empty name shows Requerido without moving on', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    expect([world.controller.getState().step, world.page().includes('Requerido')]).toEqual(['contact', true]);
  });

  it('error: a name of spaces only keeps phone and company and does not move on', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '   ' });
    const page = world.page();
    expect([world.controller.getState().step, page.includes('Requerido')]).toEqual(['contact', true]);
    expect([page.includes(`value="${BRIEF.phone}"`), page.includes(`value="${BRIEF.company}"`)]).toEqual([true, true]);
  });

  it('error: a name of only tabs or line breaks is rejected like an empty one', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '\t\n\t\r\n' });
    expect([
      world.controller.getState().step,
      world.controller.getState().errors,
      world.page().includes('Requerido'),
    ]).toEqual(['contact', { name: 'required' }, true]);
  });

  it('error: a one-character name such as " a " passes the empty check and advances', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: ' a ' });
    expect([world.controller.getState().step, world.controller.getState().errors]).toEqual(['email', {}]);
  });
});
