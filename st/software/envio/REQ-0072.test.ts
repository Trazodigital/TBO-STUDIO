/**
 * Software-level test of REQ-0072 (docs/requirements/envio.md): Un fallo de entrega conserva el _brief_ para reintento.
 *
 * @sdoc[REQ-0072]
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
import { atReview, BRIEF, leadCalls, openSilentLead, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0072 — a delivery failure keeps the brief for a retry', () => {
  it(
    'happy: on a network failure, a 5xx or a timeout it keeps the brief and releases pending',
    { timeout: 30000 },
    async () => {
      // One page at a time: each page load installs its own outside.
      const network = await atReview();
      network.network.offline = true;
      await network.visitor.submit();
      const ends = [await settled(network)];
      const server = await atReview();
      server.outside.webhook.script = 'server-error';
      await server.visitor.submit();
      ends.push(await settled(server));
      const silent = await atReview(openSilentLead());
      await silent.visitor.submit();
      ends.push(await settled(silent, 12000));
      expect(
        ends.map(({ mode, pendingAttempt, values, lastOutcome }) => [mode, pendingAttempt, values, lastOutcome]),
      ).toEqual([
        ['review', null, BRIEF, { kind: 'network' }],
        ['review', null, BRIEF, { kind: 'failed', status: 502 }],
        ['review', null, BRIEF, { kind: 'timeout' }],
      ]);
    },
  );

  it('error: when the visitor retries, no field has to be rebuilt', async () => {
    const world = await atReview();
    world.network.offline = true;
    await world.visitor.submit();
    await settled(world);
    world.network.offline = false;
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, JSON.parse(leadCalls(world)[1]?.body ?? '{}')]).toEqual(['accepted', BRIEF]);
  });
});
