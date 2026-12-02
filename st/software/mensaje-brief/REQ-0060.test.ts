/**
 * Software-level test of REQ-0060 (docs/requirements/mensaje-brief.md): Volver a _captura_ conserva los nueve campos.
 *
 * @sdoc[REQ-0060]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, atReview, BRIEF, settle, tokenCalls, useProduct } from '../../support/product';

useProduct();

const NINE_INPUTS = ['name', 'phone', 'company', 'email', 'projectType', 'budget', 'timeline', 'industry', 'message'];

describe('REQ-0060 — going back to capture keeps the nine fields', () => {
  it('happy: asking to correct restores the nine values to edit one directly and review, without reconfirming the other steps', async () => {
    const world = await atReview();
    await world.visitor.correct();
    const page = world.page();
    const editable = NINE_INPUTS.filter(
      (field) => page.includes(`name="${field}"`) || page.includes(`data-field="${field}"`),
    );
    const restored = world.controller.getState().values;
    await world.visitor.type('company', 'Acme Norte');
    await world.visitor.review();
    expect([restored, editable]).toEqual([BRIEF, NINE_INPUTS]);
    expect([world.controller.getState().mode, world.controller.getState().values]).toEqual([
      'review',
      { ...BRIEF, company: 'Acme Norte' },
    ]);
  });

  it('edge: voice active earlier is not restarted on the way back', async () => {
    const world = await atMessage();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    await settle();
    expect([world.controller.getState().mode, tokenCalls(world).length, world.live.connects.length]).toEqual([
      'capture',
      1,
      1,
    ]);
    expect(world.page()).toContain('data-orb="solving"');
  });
});
