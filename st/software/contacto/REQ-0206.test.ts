/**
 * Software-level test of REQ-0206 (docs/requirements/contacto.md): La edición del nombre limpia el error activo.
 *
 * @sdoc[REQ-0206]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "The voice proposes a value without applying it" is a voice value for the name held for
 *   the visitor's decision (a manual conflict), not yet decided.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0206 — editing the name clears the active error', () => {
  it('happy: with Requerido shown, editing the name by hand clears it without moving on', async () => {
    const world = open();
    await world.visitor.continue();
    await world.visitor.type('name', BRIEF.name);
    const { step, errors } = world.controller.getState();
    expect([step, errors, world.page().includes('Requerido')]).toEqual(['contact', {}, false]);
  });

  it('edge: a voice proposal not applied does not clear the error', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', 'A');
    await world.visitor.type('name', '');
    await world.visitor.continue();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    const { errors, values, pendingConflict } = world.controller.getState();
    expect([errors, values.name, pendingConflict?.callId, world.page().includes('Requerido')]).toEqual([
      { name: 'required' },
      '',
      'call-name',
      true,
    ]);
  });
});
