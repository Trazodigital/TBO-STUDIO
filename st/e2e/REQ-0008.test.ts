/**
 * End-to-end test of REQ-0008 (docs/requirements/sistema.md): Los eventos del navegador se dirigen al receptor técnico externo.
 *
 * @sdoc[REQ-0008]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { eventsOf, FARO_URL, leadCalls, open, pause, useProduct } from '../support/product';

useProduct();

describe('REQ-0008 — browser events go to the outside technical receiver', () => {
  it('happy: an allowed technical event emitted by the frontend uses browser-telemetry-sink', async () => {
    const world = open();
    await world.visitor.fillContact();
    const events = eventsOf(world.faro.events, 'contacto');
    expect([world.faro.configs[0]?.url, events.map((event) => event.event)]).toEqual([
      FARO_URL,
      ['tbo.contacto.start', 'tbo.contacto.end'],
    ]);
  });

  it('edge: when the receiver fails, the event does not become a commercial record', async () => {
    const world = open('failing');
    await world.visitor.fillContact();
    await pause(200);
    expect([world.outside.webhook.calls, leadCalls(world), world.network.calls]).toEqual([[], [], []]);
  });
});
