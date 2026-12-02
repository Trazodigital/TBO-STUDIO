/**
 * Software-level test of REQ-0123 (docs/requirements/recorrido-general.md): La ruta manual mantiene el orden de _captura_ aprobado.
 *
 * @sdoc[REQ-0123]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, position, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0123 — the manual route keeps the approved capture order', () => {
  it('happy: completed by hand, it goes through contact, email and the questions', async () => {
    const world = open();
    const steps = [position(world)];
    await world.visitor.fillContact();
    steps.push(position(world));
    await world.visitor.fillEmail();
    steps.push(position(world));
    await world.visitor.answerQuestions();
    steps.push(position(world));
    expect(steps).toEqual(['contact', 'email', 0, 'message']);
  });

  it('error: skipping the optional questions, it goes on to the message without Gemini', async () => {
    const world = open();
    await world.visitor.captureAll({ ...BRIEF, projectType: '', budget: '', timeline: '', industry: '' });
    expect([position(world), world.live.connects, tokenCalls(world), world.outside.gemini.calls]).toEqual([
      'message',
      [],
      [],
      [],
    ]);
  });
});
