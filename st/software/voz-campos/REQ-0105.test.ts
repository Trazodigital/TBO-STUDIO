/**
 * Software-level test of REQ-0105 (docs/requirements/voz-campos.md): Aplicar voz válida no confirma contacto o correo.
 *
 * @sdoc[REQ-0105]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, open, pause, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0105 — applying a valid voice value does not confirm contact or email', () => {
  it('happy: with the name or the email in error, a valid value applied clears the error and stays on the question', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-name', 'name', BRIEF.name);
    await settle();
    const onContact = world.controller.getState();
    await world.visitor.continue();
    await world.visitor.continue();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    const onEmail = world.controller.getState();
    expect([onContact.step, onContact.errors, onEmail.step, onEmail.errors]).toEqual(['contact', {}, 'email', {}]);
  });

  it('error: without the visitor running Continuar, voice alone does not move on', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    await world.visitor.continue();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    await pause(300);
    expect([world.controller.getState().step, world.controller.getState().values.email]).toEqual([
      'email',
      BRIEF.email,
    ]);
  });
});
