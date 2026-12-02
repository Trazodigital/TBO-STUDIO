/**
 * End-to-end test of REQ-0012 (docs/requirements/sistema.md): El emisor obtiene autorización temporal mediante gemini-token-source.
 *
 * @sdoc[REQ-0012]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - An unreachable provider is the fake Gemini token source never answering (`silent`); the SDK's
 *   own 5000 ms timeout ends the wait, in real time.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_AUTH_TOKENS_URL, open, recovered, tokenCalls, useProduct, waitForState } from '../support/product';

useProduct();

describe('REQ-0012 — the issuer gets a temporary authorization through gemini-token-source', () => {
  it('happy: when the provider accepts the issuance, an ephemeral credential comes back', async () => {
    const world = open();
    await world.startVoice();
    expect([world.outside.gemini.calls[0]?.url, tokenCalls(world)[0]?.answer]).toEqual([
      GEMINI_AUTH_TOKENS_URL,
      { token: world.outside.gemini.issued[0] },
    ]);
  });

  it('error: when the provider fails, an issuance error is reported', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    const state = await recovered(world);
    expect([tokenCalls(world)[0]?.status, state.voiceError]).toEqual([
      503,
      { cause: 'failure', code: 'provider_busy' },
    ]);
  });

  it('error: an unreachable provider is reported as an issuance error', { timeout: 20000 }, async () => {
    const world = open();
    world.outside.gemini.script = 'silent';
    await world.visitor.pressMic();
    const state = await waitForState(
      world.controller,
      (current) => current.mode === 'capture' && current.voiceError !== null,
      10000,
    );
    expect([tokenCalls(world)[0]?.status, tokenCalls(world)[0]?.answer, state.voiceError]).toEqual([
      504,
      { error: 'provider_timeout' },
      { cause: 'failure', code: 'provider_timeout' },
    ]);
  });
});
