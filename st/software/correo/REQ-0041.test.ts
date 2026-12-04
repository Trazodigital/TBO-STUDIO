/**
 * Software-level test of REQ-0041 (docs/requirements/correo.md): Continuar persiste el correo completo normalizado.
 *
 * @sdoc[REQ-0041]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

const MIXED_CASE = 'Ana.Lopez@Example.COM';

describe('REQ-0041 — Continuar stores the whole normalized email', () => {
  it('happy: a valid email with outer spaces is stored as email.trim(), its case unchanged', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: `   ${MIXED_CASE}  ` });
    expect([world.controller.getState().step, world.controller.getState().values.email]).toEqual([
      'question',
      MIXED_CASE,
    ]);
  });

  it('error case of REQ-0041, a successful Continuar: with the contact already stored, it keeps name, phone and company', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: `   ${MIXED_CASE}  ` });
    const { values } = world.controller.getState();
    expect([values.name, values.phone, values.company]).toEqual([BRIEF.name, BRIEF.phone, BRIEF.company]);
  });
});
