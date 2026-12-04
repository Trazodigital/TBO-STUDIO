/**
 * Software-level test of REQ-0141 (docs/requirements/mensaje-brief.md): La interfaz representa opcionales vacíos como Sin especificar.
 *
 * @sdoc[REQ-0141]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, open, useProduct } from '../../support/product';

useProduct();

const rowOf = (page: string, label: string) => page.match(new RegExp(`<dt>${label}</dt><dd[^>]*>([^<]*)</dd>`))?.[1];

describe('REQ-0141 — the interface shows empty optionals as Sin especificar', () => {
  it('happy: an empty optional row shows Sin especificar', async () => {
    const page = (await atReview(open(), { ...BRIEF, company: '', timeline: '' })).page();
    expect([rowOf(page, 'Empresa'), rowOf(page, 'Tiempo de entrega')]).toEqual(['Sin especificar', 'Sin especificar']);
  });

  it('error: an optional of spaces only before normalizing does not show spaces as information', async () => {
    const page = (await atReview(open(), { ...BRIEF, phone: '   ', message: ' \n  ' })).page();
    expect([rowOf(page, 'Teléfono'), rowOf(page, 'Mensaje')]).toEqual(['Sin especificar', 'Sin especificar']);
  });
});
