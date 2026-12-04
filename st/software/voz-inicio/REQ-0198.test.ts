/**
 * Software-level test of REQ-0198 (docs/requirements/voz-inicio.md): El servidor dirige los eventos de autorización al receptor de logs.
 *
 * @sdoc[REQ-0198]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0198 — the server sends the authorization events to the log receiver', () => {
  it('happy: once the issuance is resolved, the result goes through structured-log-sink to Loki', async () => {
    const world = open();
    await world.startVoice();
    await world.outside.flushBackground();
    const lines = world.outside.lokiLines().map((line) => [line.component, line.event, line.correlation_id]);
    const id = tokenCalls(world)[0]?.correlationId;
    expect(lines).toEqual([
      ['token-issuer', 'tbo.voz_inicio.start', id],
      ['token-issuer', 'tbo.voz_inicio.end', id],
    ]);
  });

  it('error: when Loki fails, the authorization is not turned into an error', async () => {
    const world = open();
    world.outside.loki.mode = 'failing';
    const session = await world.startVoice();
    await world.outside.flushBackground();
    expect([tokenCalls(world)[0]?.status, session.apiKey]).toEqual([200, world.outside.gemini.issued[0]]);
  });
});
