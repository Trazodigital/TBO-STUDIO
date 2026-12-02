/**
 * Software-level test of REQ-0061 (docs/requirements/mensaje-brief.md): La _revisión_ posterior a edición revalida los obligatorios.
 *
 * @sdoc[REQ-0061]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, useProduct } from '../../support/product';

useProduct();

describe('REQ-0061 — the review after an edit validates the required fields again', () => {
  it('happy: asking to review the corrected data requires a non-empty name.trim() and a valid email.trim()', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('name', '  Ana María  ');
    await world.visitor.type('email', ' ana.maria@example.com ');
    await world.visitor.review();
    const { mode, values } = world.controller.getState();
    expect([mode, values.name, values.email]).toEqual(['review', 'Ana María', 'ana.maria@example.com']);
  });

  it('error: an empty name, an empty email or a malformed email keeps capture with Requerido or Email inválido', async () => {
    const shown: [string, boolean][] = [];
    for (const [field, value, message] of [
      ['name', '  ', 'Requerido'],
      ['email', '', 'Requerido'],
      ['email', 'ana@example', 'Email inválido'],
    ] as const) {
      const world = await atReview();
      await world.visitor.correct();
      await world.visitor.type(field, value);
      await world.visitor.review();
      shown.push([world.controller.getState().mode, world.page().includes(message)]);
    }
    expect(shown).toEqual([
      ['capture', true],
      ['capture', true],
      ['capture', true],
    ]);
  });

  it('error: asking for review with the name emptied stays in capture with Requerido', async () => {
    const world = await atReview();
    await world.visitor.correct();
    await world.visitor.type('name', '');
    await world.visitor.review();
    expect([
      world.controller.getState().mode,
      world.controller.getState().errors,
      world.page().includes('Requerido'),
    ]).toEqual(['capture', { name: 'required' }, true]);
  });
});
