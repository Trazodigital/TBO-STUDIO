/**
 * Software-level test of REQ-0059 (docs/requirements/mensaje-brief.md): El _brief_ presenta las nueve filas en el orden acordado.
 *
 * @sdoc[REQ-0059]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, open, useProduct } from '../../support/product';

useProduct();

const rows = (page: string) => [...page.matchAll(/<dt>[^<]*<\/dt><dd[^>]*>([^<]*)<\/dd>/g)].map((row) => row[1]);

describe('REQ-0059 — the brief presents the nine rows in the agreed order', () => {
  it('happy: on review it shows name, phone, company, email, projectType, budget, timeline, industry and message', async () => {
    const world = await atReview();
    expect(rows(world.page())).toEqual([
      BRIEF.name,
      BRIEF.phone,
      BRIEF.company,
      BRIEF.email,
      'Landing Page',
      '$10,000 – $20,000 MXN',
      '1 – 3 meses',
      'Retail / E-commerce',
      BRIEF.message,
    ]);
  });

  it('error: an empty optional shows Sin especificar, the catalog rows with human labels', async () => {
    const world = await atReview(open(), { ...BRIEF, phone: '', budget: '', message: '' });
    expect(rows(world.page())).toEqual([
      BRIEF.name,
      'Sin especificar',
      BRIEF.company,
      BRIEF.email,
      'Landing Page',
      'Sin especificar',
      '1 – 3 meses',
      'Retail / E-commerce',
      'Sin especificar',
    ]);
  });

  it('error: with every optional field empty, each optional row shows Sin especificar; name and email show their values', async () => {
    const empty = { phone: '', company: '', projectType: '', budget: '', timeline: '', industry: '', message: '' };
    const world = await atReview(open(), { ...BRIEF, ...empty });
    expect(rows(world.page())).toEqual([
      BRIEF.name,
      'Sin especificar',
      'Sin especificar',
      BRIEF.email,
      'Sin especificar',
      'Sin especificar',
      'Sin especificar',
      'Sin especificar',
      'Sin especificar',
    ]);
  });
});
