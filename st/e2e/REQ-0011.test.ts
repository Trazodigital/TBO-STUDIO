/**
 * End-to-end test of REQ-0011 (docs/requirements/sistema.md): La interfaz solicita autorización temporal mediante token-issuance-api.
 *
 * @sdoc[REQ-0011]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, tokenCalls, useProduct } from '../support/product';

useProduct();

describe('REQ-0011 — the interface asks for a temporary authorization through token-issuance-api', () => {
  it('happy: with the permission granted, starting voice asks the server for the ephemeral credential', async () => {
    const world = open();
    await world.startVoice();
    expect(tokenCalls(world).map((call) => [call.method, call.path, call.status])).toEqual([
      ['POST', '/api/voice-token', 200],
    ]);
  });

  it('error: with the permission denied, no authorization is asked for', async () => {
    const world = open();
    world.audio.permission = 'deny';
    await world.visitor.pressMic();
    await recovered(world);
    expect([world.network.calls, world.outside.gemini.calls]).toEqual([[], []]);
  });
});
