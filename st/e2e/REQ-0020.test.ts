/**
 * End-to-end test of REQ-0020 (docs/requirements/sistema.md): La clave permanente permanece exclusivamente en servidor.
 *
 * @sdoc[REQ-0020]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, tokenCalls, useProduct } from '../support/product';

useProduct();

describe('REQ-0020 — the permanent key stays on the server only', () => {
  it('happy: when the browser asks for authorization, it receives only the ephemeral credential', async () => {
    const world = open();
    const session = await world.startVoice();
    expect([Object.keys(tokenCalls(world)[0]?.answer as object), session.apiKey !== GEMINI_API_KEY]).toEqual([
      ['token'],
      true,
    ]);
  });

  it('error: inspected answers and events do not hold the permanent key', async () => {
    const world = open();
    await world.startVoice();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await recovered(world);
    await world.outside.flushBackground();
    const seen = JSON.stringify([
      world.network.calls,
      world.faro.events,
      world.faro.metas,
      world.outside.lokiLines(),
      world.page(),
    ]);
    expect(seen.includes(GEMINI_API_KEY)).toBe(false);
  });
});
