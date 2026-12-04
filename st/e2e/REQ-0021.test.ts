/**
 * End-to-end test of REQ-0021 (docs/requirements/sistema.md): La consulta manual funciona sin una _sesión de voz_.
 *
 * @sdoc[REQ-0021]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, open, recovered, settled, tokenCalls, useProduct } from '../support/product';

useProduct();

describe('REQ-0021 — the manual consultation works without a voice session', () => {
  it('happy: completing the manual journey, the visitor can confirm the brief', async () => {
    const world = await atReview();
    await world.visitor.submit();
    expect([(await settled(world)).mode, world.live.connects, tokenCalls(world)]).toEqual(['accepted', [], []]);
  });

  it('error: when the voice provider does not answer, the manual route stays whole', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await atReview(world);
    await world.visitor.submit();
    expect((await settled(world)).mode).toBe('accepted');
  });
});
