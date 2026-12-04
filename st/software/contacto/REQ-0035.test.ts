/**
 * Software-level test of REQ-0035 (docs/requirements/contacto.md): Enter en contacto ejecuta únicamente Continuar de contacto.
 *
 * @sdoc[REQ-0035]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Pressing Enter in a contact input is the form's Continuar: the scripted visitor sends it
 *   as `continue`, the action capture-form wires Enter to (the stack has no DOM to press a key
 *   in).
 * - Enter in the phone or the company input is the same Continuar: the browser submits the form
 *   an input is in, so the page is read to see that both inputs are inside the contact form.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0035 — Enter in contact runs only the contact step Continuar', () => {
  it('happy: Enter with a valid name opens the email step without sending a request', async () => {
    const world = open();
    await world.visitor.type('name', BRIEF.name);
    await world.visitor.continue();
    const { mode, step } = world.controller.getState();
    expect([mode, step, world.network.calls, world.outside.webhook.calls]).toEqual(['capture', 'email', [], []]);
  });

  it('edge: Enter with an empty name shows Requerido without any POST', async () => {
    const world = open();
    await world.visitor.continue();
    expect([world.controller.getState().step, world.page().includes('Requerido')]).toEqual(['contact', true]);
    expect([world.network.calls, world.outside.webhook.calls]).toEqual([[], []]);
  });

  it('happy: Enter in the phone or company field with a valid name opens email and sends no request', async () => {
    const world = open();
    const form = world.page().match(/<form[\s\S]*?<\/form>/)?.[0] ?? '';
    await world.visitor.type('name', BRIEF.name);
    await world.visitor.type('phone', BRIEF.phone);
    await world.visitor.type('company', BRIEF.company);
    await world.visitor.continue();
    const { mode, step } = world.controller.getState();
    expect([form.includes('name="phone"'), form.includes('name="company"')]).toEqual([true, true]);
    expect([mode, step, world.network.calls, world.outside.webhook.calls]).toEqual(['capture', 'email', [], []]);
  });

  it('edge: Enter with a name of only spaces shows Requerido and sends no POST', async () => {
    const world = open();
    await world.visitor.type('name', '    ');
    await world.visitor.continue();
    expect([world.controller.getState().step, world.page().includes('Requerido')]).toEqual(['contact', true]);
    expect([world.network.calls, world.outside.webhook.calls]).toEqual([[], []]);
  });
});
