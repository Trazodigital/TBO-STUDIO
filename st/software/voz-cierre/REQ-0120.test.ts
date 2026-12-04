/**
 * Software-level test of REQ-0120 (docs/requirements/voz-cierre.md): La continuación tras cierre no exige reactivar voz.
 *
 * @sdoc[REQ-0120]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, open, position, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0120 — going on after the close does not require voice again', () => {
  it('happy: with voice turned off without a failure, the visitor completes the request by hand', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    await atReview(world);
    await world.visitor.submit();
    expect([(await settled(world)).mode, world.live.connects.length]).toEqual(['accepted', 1]);
  });

  it('error: with no late event received, no error branch has to be crossed', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    const page = world.page();
    await world.visitor.captureAll();
    expect([world.controller.getState().voiceError, page.includes('data-voice-error'), position(world)]).toEqual([
      null,
      false,
      'message',
    ]);
  });
});
