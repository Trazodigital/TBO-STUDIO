/**
 * Software-level test of REQ-0036 (docs/requirements/contacto.md): Sólo una actualización de nombre realmente aplicada limpia su error.
 *
 * @sdoc[REQ-0036]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A proposal "not accepted" is a voice value that conflicts with the visitor's own edit of
 *   the name (a manual conflict) and that the visitor keeps out with "keep".
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0036 — only a name update really applied clears its error', () => {
  it('happy: with Requerido shown, a valid voice value applied without a manual conflict clears it', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.continue();
    const shown = world.page().includes('Requerido');
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    expect([shown, world.controller.getState().errors, world.page().includes('Requerido')]).toEqual([true, {}, false]);
  });

  it('error: a proposal the visitor does not accept does not clear the error', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', 'A');
    await world.visitor.type('name', '');
    await world.visitor.continue();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    await world.visitor.decide('keep');
    const { errors, values } = world.controller.getState();
    expect([errors, values.name, results(session), world.page().includes('Requerido')]).toEqual([
      { name: 'required' },
      '',
      [['call-name', 'rejected']],
      true,
    ]);
  });

  it('error: an empty or space-only voice name proposal that gets refused leaves Requerido shown', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.continue();
    const shown = world.page().includes('Requerido');
    session.toolCall('call-spaces', 'name', '   ');
    session.toolCall('call-empty', 'name', '');
    await settle();
    expect([shown, results(session), world.controller.getState().errors, world.page().includes('Requerido')]).toEqual([
      true,
      [
        ['call-spaces', 'error'],
        ['call-empty', 'error'],
      ],
      { name: 'required' },
      true,
    ]);
  });
});
