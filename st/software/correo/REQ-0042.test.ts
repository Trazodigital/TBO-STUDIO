/**
 * Software-level test of REQ-0042 (docs/requirements/correo.md): Cada pulsación de Continuar resuelve una sola rama de correo.
 *
 * @sdoc[REQ-0042]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0042 — each Continuar resolves one email branch', () => {
  it('happy: a valid email opens projectType without any error', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail();
    const { step, questionIndex, errors } = world.controller.getState();
    expect([step, questionIndex, errors, world.page().includes('data-field="projectType"')]).toEqual([
      'question',
      0,
      {},
      true,
    ]);
  });

  it('edge: a non-empty invalid email does not run the valid branch', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    const { step, errors } = world.controller.getState();
    expect([step, errors, world.page().includes('data-field="projectType"')]).toEqual([
      'email',
      { email: 'invalid_email' },
      false,
    ]);
  });
});
