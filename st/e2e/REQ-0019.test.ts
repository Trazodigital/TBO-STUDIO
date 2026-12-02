/**
 * End-to-end test of REQ-0019 (docs/requirements/sistema.md): El servidor registra el resultado técnico de validación y entrega.
 *
 * @sdoc[REQ-0019]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A POST that never reaches the server, or an answer that never comes back, is the browser's
 *   network holding or refusing the request (st/support/product.ts, openSilentLead; the
 *   network offline); the client's own bound runs in real time.
 */
import { describe, expect, it } from 'vitest';
import { atReview, leadCalls, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0019 — the server records the technical result of validation and delivery', () => {
  it('happy: when the attempt is resolved, its technical result is recorded', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    const lines = world.outside.lokiLines().map((line) => [line.component, line.event, line.correlation_id]);
    const id = leadCalls(world)[0]?.correlationId;
    expect(lines).toEqual([
      ['lead-submitter', 'tbo.envio.start', id],
      ['lead-submitter', 'tbo.envio.end', id],
    ]);
  });

  it('error: when the POST never reaches the server, no receipt record is invented', async () => {
    const world = await atReview();
    world.network.offline = true;
    await world.visitor.submit();
    await settled(world);
    await world.outside.flushBackground();
    expect([world.outside.lokiLines(), world.outside.stdout, world.controller.getState().lastOutcome]).toEqual([
      [],
      [],
      { kind: 'network' },
    ]);
  });
});
