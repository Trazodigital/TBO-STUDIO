/**
 * Software-level test of REQ-0081 (docs/requirements/envio.md): El navegador informa fallos locales sin depender del backend.
 *
 * @sdoc[REQ-0081]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A lead-submitter that never answers the browser is the browser's network holding the
 *   request (st/support/product.ts, openSilentLead); the client's own bound (10 s, REQ-0144)
 *   ends the wait. These tests wait for that bound in real time.
 */
import { describe, expect, it } from 'vitest';
import { atReview, eventsOf, openSilentLead, settled, useProduct, type World } from '../../support/product';

useProduct();

const lastEnvio = (world: World) => eventsOf(world.faro.events, 'envio').at(-1);

describe('REQ-0081 — the browser reports local failures without relying on the backend', () => {
  it(
    'happy: when the network fails or the local deadline passes, a technical failure goes to the browser telemetry sink',
    { timeout: 30000 },
    async () => {
      const offline = await atReview();
      offline.network.offline = true;
      await offline.visitor.submit();
      await settled(offline);
      const silent = await atReview(openSilentLead());
      await silent.visitor.submit();
      await settled(silent, 12000);
      expect([
        lastEnvio(offline)?.event,
        lastEnvio(offline)?.outcome,
        lastEnvio(silent)?.event,
        lastEnvio(silent)?.outcome,
      ]).toEqual(['tbo.envio.error', 'network', 'tbo.envio.error', 'timeout']);
    },
  );

  it('error: when the POST never reaches the server, the client event can still be checked', async () => {
    const world = await atReview();
    world.network.offline = true;
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const [start, error] = eventsOf(world.faro.events, 'envio');
    expect([
      start?.event,
      error?.event,
      error?.requirement,
      error?.correlation_id === start?.correlation_id,
      world.outside.lokiLines(),
    ]).toEqual(['tbo.envio.start', 'tbo.envio.error', 'REQ-0180', true, []]);
  });
});
