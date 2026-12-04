/**
 * Software-level test of REQ-0135 (docs/requirements/contacto.md): La interfaz sustituye contacto por detalles tras validar.
 *
 * @sdoc[REQ-0135]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0135 — the interface replaces contact with the details once valid', () => {
  it('happy: Continuar with a valid name presents Correo Corporativo in place of DATOS DE CONTACTO', async () => {
    const world = open();
    await world.visitor.fillContact();
    const page = world.page();
    expect([page.includes('Correo Corporativo'), page.includes('DATOS DE CONTACTO')]).toEqual([true, false]);
  });

  it('error: Continuar with an empty name keeps DATOS DE CONTACTO', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '' });
    const page = world.page();
    expect([page.includes('DATOS DE CONTACTO'), page.includes('Correo Corporativo')]).toEqual([true, false]);
  });
});
