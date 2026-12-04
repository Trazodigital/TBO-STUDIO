/**
 * End-to-end test of REQ-0025 (docs/requirements/sistema.md): La observabilidad no sustituye la recepción comercial de solicitudes.
 *
 * @sdoc[REQ-0025]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, eventsOf, open, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0025 — observability does not stand in for the commercial receipt of requests', () => {
  it('happy: a technical event accepted by its receiver leaves only operational evidence', async () => {
    const world = open();
    await world.visitor.fillContact();
    await world.startVoice();
    await world.outside.flushBackground();
    expect([world.faro.events.length > 0, world.outside.lokiLines().length > 0, world.outside.webhook.calls]).toEqual([
      true,
      true,
      [],
    ]);
  });

  it('edge: when the commercial destination does not confirm, the event does not credit a commercial delivery', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    await world.outside.flushBackground();
    const ends = [...eventsOf(world.faro.events, 'envio'), ...world.outside.lokiLines()]
      .map((event) => event.event)
      .filter((name) => name.endsWith('.end'));
    expect([state.mode, ends.filter((name) => name.startsWith('tbo.envio.'))]).toEqual(['review', []]);
  });
});
