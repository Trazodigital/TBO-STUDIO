/**
 * Software-level test of REQ-0030 (docs/requirements/contacto.md): La _captura_ presenta los tres campos de contacto desde el inicio.
 *
 * @sdoc[REQ-0030]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, useProduct } from '../../support/product';

useProduct();

const CONTACT_INPUTS = ['name="name"', 'name="phone"', 'name="company"'];

describe('REQ-0030 — the contact fields are shown from the start', () => {
  it('happy: shows name, phone and company when the capture is shown', () => {
    const world = open();
    const page = world.page();
    expect(CONTACT_INPUTS.filter((input) => page.includes(input))).toEqual(CONTACT_INPUTS);
  });

  it('edge: the three fields are already visible before any other button is pressed', () => {
    const world = open();
    const page = world.page();
    expect([world.network.calls, world.live.connects, world.controller.getState().step]).toEqual([[], [], 'contact']);
    expect([CONTACT_INPUTS.every((input) => page.includes(input)), page.includes('name="email"')]).toEqual([
      true,
      false,
    ]);
  });
});
