/**
 * Software-level test of REQ-0192 (docs/requirements/voz-inicio.md): La interfaz token-issuance-api sólo solicita autorización con permiso de micrófono concedido.
 *
 * @sdoc[REQ-0192]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0192 — token-issuance-api asks for authorization only with the microphone permission granted', () => {
  it('happy: once the permission is granted, the interface asks the server for a single-use authorization', async () => {
    const world = open();
    await world.startVoice();
    expect(tokenCalls(world).map((call) => [call.method, call.path, call.body, call.status])).toEqual([
      ['POST', '/api/voice-token', '', 200],
    ]);
  });

  it('error: without the permission granted, the interface does not contact token-issuer', async () => {
    const world = open();
    world.audio.permission = 'none';
    await world.visitor.pressMic();
    await recovered(world);
    expect([world.network.calls, world.trace]).toEqual([[], ['microphone:none']]);
  });
});
