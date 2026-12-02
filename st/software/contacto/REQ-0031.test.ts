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
});
