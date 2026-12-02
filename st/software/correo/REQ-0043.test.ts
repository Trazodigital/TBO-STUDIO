/**
 * Software-level test of REQ-0043 (docs/requirements/correo.md): La validación de correo conserva el contacto previo.
 *
 * @sdoc[REQ-0043]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, recovered, useProduct } from '../../support/product';

useProduct();

describe('REQ-0043 — the email validation keeps the earlier contact', () => {
  it('happy: an email that fails validation keeps name, phone and company', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@' });
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual([
      'email',
      BRIEF.name,
      BRIEF.phone,
      BRIEF.company,
    ]);
  });

  it('error: with Gemini unavailable, the manual correction is still available', async () => {
    const world = await atEmail();
    world.outside.gemini.script = 'busy';
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@' });
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.fillEmail();
    const { step, values } = world.controller.getState();
    expect([step, values.email, values.name, world.live.connects]).toEqual(['question', BRIEF.email, BRIEF.name, []]);
  });
});
