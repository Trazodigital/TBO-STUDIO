/**
 * End-to-end test of REQ-0003 (docs/requirements/sistema.md): El servidor entrega únicamente una _credencial efímera_ al navegador.
 *
 * @sdoc[REQ-0003]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, tokenCalls, useProduct } from '../support/product';

useProduct();

describe('REQ-0003 — the server gives the browser only an ephemeral credential', () => {
  it('happy: with the permission granted, the temporary authorization returns the ephemeral credential', async () => {
    const world = open();
    const session = await world.startVoice();
    expect([tokenCalls(world)[0]?.answer, session.apiKey]).toEqual([
      { token: world.outside.gemini.issued[0] },
      world.outside.gemini.issued[0],
    ]);
  });

  it('error: when the issuance fails, an error comes back without the permanent key', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    const [call] = tokenCalls(world);
    expect([call?.status, call?.answer, JSON.stringify(call).includes(GEMINI_API_KEY)]).toEqual([
      503,
      { error: 'provider_busy' },
      false,
    ]);
  });
});
