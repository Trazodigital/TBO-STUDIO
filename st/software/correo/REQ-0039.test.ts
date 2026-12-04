/**
 * Software-level test of REQ-0039 (docs/requirements/correo.md): Continuar rechaza correo que no cumple la expresión acordada.
 *
 * @sdoc[REQ-0039]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0039 — Continuar refuses an email off the agreed expression', () => {
  it('happy: a non-empty email that fails /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/ after trim() shows Email inválido without moving on', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: ' ana lopez@example.com ' });
    expect([world.controller.getState().step, world.page().includes('Email inválido')]).toEqual(['email', true]);
  });

  it('error: usuario@localhost is refused without relying on HTML5 validation', async () => {
    const world = await atEmail();
    const input = world.page().match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? '';
    await world.visitor.fillEmail({ ...BRIEF, email: 'usuario@localhost' });
    expect([world.controller.getState().errors, world.page().includes('Email inválido')]).toEqual([
      { email: 'invalid_email' },
      true,
    ]);
    expect([input.includes('type="email"'), input.includes('required'), input.includes('pattern=')]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('happy: "@b.c", "a@b." and "a@@b.c" show Email inválido at the email step without moving on', async () => {
    const shown: [string, string, boolean][] = [];
    for (const email of ['@b.c', 'a@b.', 'a@@b.c']) {
      const world = await atEmail();
      await world.visitor.fillEmail({ ...BRIEF, email });
      shown.push([email, world.controller.getState().step, world.page().includes('Email inválido')]);
    }
    expect(shown).toEqual([
      ['@b.c', 'email', true],
      ['a@b.', 'email', true],
      ['a@@b.c', 'email', true],
    ]);
  });

  it('happy: Continuar with "ana.empresa.com" (no @) shows Email inválido and stays at the email step', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana.empresa.com' });
    expect([world.controller.getState().step, world.page().includes('Email inválido')]).toEqual(['email', true]);
  });

  it('happy: the shortest valid shape, "a@b.c", is accepted', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: 'a@b.c' });
    expect([world.controller.getState().step, world.controller.getState().values.email]).toEqual(['question', 'a@b.c']);
  });
});
