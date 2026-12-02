/**
 * End-to-end test of REQ-0009 (docs/requirements/sistema.md): Los eventos del servidor se dirigen al receptor técnico externo.
 *
 * @sdoc[REQ-0009]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, open, settled, useProduct, webhookPosts } from '../support/product';

useProduct();

describe('REQ-0009 — server events go to the outside technical receiver', () => {
  it('happy: an allowed technical event emitted by the server uses structured-log-sink', async () => {
    const world = open();
    await world.startVoice();
    await world.outside.flushBackground();
    expect([world.outside.loki.pushes.length > 0, world.outside.lokiLines().map((line) => line.event)]).toEqual([
      true,
      ['tbo.voz_inicio.start', 'tbo.voz_inicio.end'],
    ]);
  });

  it('edge: when the receiver fails, the event does not become a commercial record', async () => {
    const world = await atReview();
    world.outside.loki.mode = 'failing';
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const delivered = webhookPosts(world).map((call) => Object.keys(JSON.parse(call.body) as object));
    const technical = ['event', 'requirement', 'correlation_id', 'component', 'outcome'];
    expect([
      delivered.length,
      delivered.flat().filter((key) => technical.includes(key)),
      leadCalls(world)[0]?.status,
    ]).toEqual([1, [], 202]);
  });
});
