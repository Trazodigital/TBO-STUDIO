/**
 * Software-level test of REQ-0033 (docs/requirements/contacto.md): La edición del nombre no ejecuta Continuar.
 *
 * @sdoc[REQ-0033]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0033 — editing the name does not run Continuar', () => {
  it('happy: with Requerido shown, typing a name stays on contact until Continuar', async () => {
    const world = open();
    await world.visitor.continue();
    await world.visitor.type('name', BRIEF.name);
    const typed = world.controller.getState().step;
    await world.visitor.continue();
    expect([typed, world.controller.getState().step]).toEqual(['contact', 'email']);
  });

  it('edge: with Requerido shown, a valid voice value applied stays on contact without moving on', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    const { step, values } = world.controller.getState();
    expect([step, values.name, results(session)]).toEqual(['contact', BRIEF.name, [['call-name', 'ok']]]);
  });
});
