/**
 * Software-level test of REQ-0124 (docs/requirements/recorrido-general.md): La autorización del recorrido se obtiene por el emisor.
 *
 * @sdoc[REQ-0124]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0124 — the journey authorization comes from the issuer', () => {
  it('happy: with the permission granted, asking for voice gets an ephemeral credential from token-issuer', async () => {
    const world = open();
    const session = await world.startVoice();
    expect([tokenCalls(world)[0]?.answer, session.apiKey]).toEqual([
      { token: world.outside.gemini.issued[0] },
      world.outside.gemini.issued[0],
    ]);
  });

  it('error: when the issuer fails, it does not connect with the permanent key', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    expect([world.live.connects.filter((connect) => connect.apiKey === GEMINI_API_KEY), world.live.connects]).toEqual([
      [],
      [],
    ]);
  });
});
