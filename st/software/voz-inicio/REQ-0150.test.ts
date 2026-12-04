/**
 * Software-level test of REQ-0150 (docs/requirements/voz-inicio.md): El emisor obtiene una autorización temporal de un uso.
 *
 * @sdoc[REQ-0150]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the token issuer asks Gemini for is read at the fake Gemini token source, as the real
 *   @google/genai 3.2.0 SDK sends it (`uses`, `expireTime`, `newSessionExpireTime`, and the
 *   constraints that lock llenar_campo in).
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0150 — the issuer gets a single-use temporary authorization', () => {
  it('happy: with the microphone authorized and the provider accepting, it gives back an ephemeral credential with uses:1', async () => {
    const world = open();
    await world.startVoice();
    expect([world.outside.gemini.calls[0]?.body.uses, tokenCalls(world)[0]?.answer]).toEqual([
      1,
      { token: world.outside.gemini.issued[0] },
    ]);
  });

  it('error: when the provider refuses, it gives back an error without the key', async () => {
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
