/**
 * Software-level test of REQ-0038 (docs/requirements/correo.md): Continuar exige correo no vacío tras trim().
 *
 * @sdoc[REQ-0038]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0038 — Continuar requires an email not empty after trim()', () => {
  it('happy: Continuar with an empty string shows Requerido without moving on', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: '' });
    expect([world.controller.getState().step, world.page().includes('Requerido')]).toEqual(['email', true]);
  });

  it('error: Continuar with spaces shows Requerido before any format check', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: '    ' });
    const page = world.page();
    expect([world.controller.getState().errors, page.includes('Requerido'), page.includes('Email inválido')]).toEqual([
      { email: 'required' },
      true,
      false,
    ]);
  });

  it('error: a one-character email "a" passes the empty check and gets Email inválido', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'a' });
    const page = world.page();
    expect([world.controller.getState().errors, page.includes('Email inválido'), page.includes('Requerido')]).toEqual([
      { email: 'invalid_email' },
      true,
      false,
    ]);
  });
});
