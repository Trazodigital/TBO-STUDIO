/**
 * Software-level test of REQ-0193 (docs/requirements/voz-inicio.md): La emisión utiliza el proveedor mediante gemini-token-source.
 *
 * @sdoc[REQ-0193]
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
import { GEMINI_API_KEY, GEMINI_AUTH_TOKENS_URL, open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0193 — the issuance uses the provider through gemini-token-source', () => {
  it('happy: asking for a temporary authorization, the issuer uses gemini-token-source', async () => {
    const world = open();
    await world.startVoice();
    const [call] = world.outside.gemini.calls;
    expect([world.outside.gemini.calls.length, call?.url, call?.apiKey]).toEqual([
      1,
      GEMINI_AUTH_TOKENS_URL,
      GEMINI_API_KEY,
    ]);
  });

  it('error: when the provider refuses, it gives back an error without a credential', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    expect([tokenCalls(world)[0]?.answer, world.live.connects]).toEqual([{ error: 'provider_busy' }, []]);
  });
});
