/**
 * Software-level test of REQ-0040 (docs/requirements/correo.md): Actualizar correo limpia su error sin avanzar.
 *
 * @sdoc[REQ-0040]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0040 — updating the email clears its error without moving on', () => {
  it('happy: with the email error shown, a manual edit clears it and keeps the email step', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    await world.visitor.type('email', BRIEF.email);
    const { step, errors } = world.controller.getState();
    expect([step, errors, world.page().includes('Email inválido')]).toEqual(['email', {}, false]);
  });

  it('edge: with the email error shown, a valid voice value is applied without confirming the question', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    const { step, errors, values } = world.controller.getState();
    expect([step, errors, values.email]).toEqual(['email', {}, BRIEF.email]);
  });
});
