/**
 * Software-level test of REQ-0045 (docs/requirements/correo.md): Una propuesta de voz no aceptada no cambia el correo.
 *
 * @sdoc[REQ-0045]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, results, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0045 — a voice proposal not accepted does not change the email', () => {
  it('happy: with the email edited by hand, the visitor turns down the replacement and keeps the email and its error', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    await world.visitor.type('email', 'ana@example');
    await world.visitor.continue();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    await world.visitor.decide('keep');
    const { values, errors } = world.controller.getState();
    expect([values.email, errors, results(session)]).toEqual([
      'ana@example',
      { email: 'invalid_email' },
      [['call-email', 'rejected']],
    ]);
  });

  it('edge: with the voice session closed, the proposal is discarded', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    await world.visitor.type('email', 'ana@example');
    await world.visitor.pressMic();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    expect([
      world.controller.getState().values.email,
      world.controller.getState().pendingConflict,
      results(session),
    ]).toEqual(['ana@example', null, []]);
  });
});
