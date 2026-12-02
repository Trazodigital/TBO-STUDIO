/**
 * Software-level test of REQ-0197 (docs/requirements/voz-cierre.md): Los fallos del navegador se notifican al receptor técnico externo.
 *
 * @sdoc[REQ-0197]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, eventsOf, open, recovered, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0197 — browser failures are reported to the outside technical receiver', () => {
  it('happy: on a voice failure, an event goes through browser-telemetry-sink to Faro', async () => {
    const world = open();
    (await world.startVoice()).drop();
    await recovered(world);
    const error = eventsOf(world.faro.events, 'voz_cierre').at(-1);
    expect([world.faro.configs.length, error?.event, error?.requirement, error?.outcome]).toEqual([
      1,
      'tbo.voz_cierre.error',
      'REQ-0187',
      'channel_error',
    ]);
  });

  it('error: when Faro fails, manual continuation is not blocked', async () => {
    const world = open('failing');
    (await world.startVoice()).drop();
    await recovered(world);
    await atReview(world);
    await world.visitor.submit();
    expect([(await settled(world)).mode, world.faro.events]).toEqual(['accepted', []]);
  });
});
