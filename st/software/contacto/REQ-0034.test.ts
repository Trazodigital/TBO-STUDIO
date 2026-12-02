/**
 * Software-level test of REQ-0034 (docs/requirements/contacto.md): El contacto admite teléfono y organización vacíos.
 *
 * @sdoc[REQ-0034]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, recovered, useProduct } from '../../support/product';

useProduct();

describe('REQ-0034 — contact accepts an empty phone and organization', () => {
  it('happy: with a valid name and no phone or company, it moves on to the email', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, phone: '', company: '' });
    const { step, errors } = world.controller.getState();
    expect([step, errors]).toEqual(['email', {}]);
    expect(world.page()).toContain('name="email"');
  });

  it('error: with the voice service down, the visitor continues by hand', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.fillContact({ ...BRIEF, phone: '', company: '' });
    expect([world.controller.getState().step, world.live.connects]).toEqual(['email', []]);
  });
});
