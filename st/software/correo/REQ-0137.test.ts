/**
 * Software-level test of REQ-0137 (docs/requirements/correo.md): La interfaz apila el correo confirmado.
 *
 * @sdoc[REQ-0137]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0137 — the interface stacks the confirmed email', () => {
  it('happy: a valid email confirmed with Continuar is shown as a compact row above projectType', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail();
    const page = world.page();
    const row = page.indexOf(`>${BRIEF.email}</span>`);
    const question = page.indexOf('data-field="projectType"');
    expect([row >= 0, question > row]).toEqual([true, true]);
  });

  it('error: Continuar with an invalid email does not stack it as done', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    const page = world.page();
    expect([page.includes('>ana@example</span>'), page.includes('data-field="projectType"')]).toEqual([false, false]);
  });
});
