/**
 * Software-level test of REQ-0191 (docs/requirements/contacto.md): La interfaz de consulta presenta los campos de contacto al acceder a _captura_.
 *
 * @sdoc[REQ-0191]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

const LABELED_INPUTS = [
  'for="tbo-name"',
  'name="name"',
  'for="tbo-phone"',
  'name="phone"',
  'for="tbo-company"',
  'name="company"',
];

describe('REQ-0191 — the consultation interface presents the contact fields on entering capture', () => {
  it('happy: presents name, phone and company, each with its label, when capture is shown', () => {
    const page = open().page();
    expect(LABELED_INPUTS.filter((part) => page.includes(part))).toEqual(LABELED_INPUTS);
  });

  it('error: with no other button pressed, the three fields are already visible and editable', async () => {
    const world = open();
    await world.visitor.type('phone', BRIEF.phone);
    const page = world.page();
    expect([world.controller.getState().step, LABELED_INPUTS.every((part) => page.includes(part))]).toEqual([
      'contact',
      true,
    ]);
    expect(page).toContain(`value="${BRIEF.phone}"`);
  });
});
