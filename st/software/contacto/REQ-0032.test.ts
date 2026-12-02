/**
 * Software-level test of REQ-0032 (docs/requirements/contacto.md): Continuar persiste los datos de contacto normalizados.
 *
 * @sdoc[REQ-0032]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0032 — Continuar stores the normalized contact data', () => {
  it('happy: stores name, phone and company with trim()', async () => {
    const world = open();
    await world.visitor.fillContact({
      ...BRIEF,
      name: `  ${BRIEF.name} `,
      phone: ` ${BRIEF.phone}  `,
      company: `\t${BRIEF.company} `,
    });
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual([
      'email',
      BRIEF.name,
      BRIEF.phone,
      BRIEF.company,
    ]);
  });

  it('error: phone and company of spaces only are stored as empty strings', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, phone: '   ', company: '  ' });
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual(['email', BRIEF.name, '', '']);
  });

  it('happy: trimming keeps the inner spaces, so "Ana  María" is saved unchanged', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: ' Ana  María ' });
    const { step, values } = world.controller.getState();
    expect([step, values.name]).toEqual(['email', 'Ana  María']);
  });

  it('error: a phone and a company left empty are saved as empty strings', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, phone: '', company: '' });
    const { step, values } = world.controller.getState();
    expect([step, values.name, values.phone, values.company]).toEqual(['email', BRIEF.name, '', '']);
  });
});
