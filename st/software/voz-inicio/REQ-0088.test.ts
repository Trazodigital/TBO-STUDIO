/**
 * Software-level test of REQ-0088 (docs/requirements/voz-inicio.md): Cada activación permite como máximo un intento WSS.
 *
 * @sdoc[REQ-0088]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, pause, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0088 — each activation allows at most one WSS attempt', () => {
  it('happy: with a valid ephemeral credential, voice opens the direct WSS once', async () => {
    const world = open();
    const session = await world.startVoice();
    await pause(300);
    expect([world.live.connects, session.apiKey]).toEqual([
      [{ apiKey: world.outside.gemini.issued[0], apiVersion: 'v1beta' }],
      world.outside.gemini.issued[0],
    ]);
  });

  it('error: when the handshake fails, it neither retries by itself nor reuses the token', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    world.live.script = 'ready';
    await pause(1000);
    expect([world.live.connects.length, tokenCalls(world).length, world.controller.getState().voiceError]).toEqual([
      1,
      1,
      { cause: 'failure', code: 'connect_failed' },
    ]);
  });
});
