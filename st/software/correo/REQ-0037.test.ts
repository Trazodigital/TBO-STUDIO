/**
 * Software-level test of REQ-0037 (docs/requirements/correo.md): Correo Corporativo admite dominios personales y corporativos.
 *
 * @sdoc[REQ-0037]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0037 — Correo Corporativo accepts personal and corporate domains', () => {
  it('happy: once the contact is confirmed, the email step keeps name, phone and company', async () => {
    const world = await atEmail();
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual([
      'email',
      BRIEF.name,
      BRIEF.phone,
      BRIEF.company,
    ]);
  });

  it('edge: persona@gmail.com is not refused for being a personal domain', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'persona@gmail.com' });
    const { step, errors, values } = world.controller.getState();
    expect([step, errors, values.email]).toEqual(['question', {}, 'persona@gmail.com']);
  });
});
