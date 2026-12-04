/**
 * Software-level test of REQ-0131 (docs/requirements/recorrido-general.md): La consulta integrada muestra contacto sin selección previa de ruta.
 *
 * @sdoc[REQ-0131]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0131 — the integrated consultation shows contact with no route chosen first', () => {
  it('happy: entering capture shows DATOS DE CONTACTO and the solving panel', () => {
    const page = open().page();
    expect([page.includes('DATOS DE CONTACTO'), page.includes('data-orb="solving"')]).toEqual([true, true]);
  });

  it('error: with neither manual nor voice chosen, the form is already available', async () => {
    const world = open();
    await world.visitor.fillContact();
    expect([position(world), world.live.connects, world.audio.tracks]).toEqual(['email', [], []]);
  });
});
