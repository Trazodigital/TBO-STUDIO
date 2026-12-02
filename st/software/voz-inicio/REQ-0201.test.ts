/**
 * Software-level test of REQ-0201 (docs/requirements/voz-inicio.md): La emisión usa dependencias configuradas sin salto comercial adicional.
 *
 * @sdoc[REQ-0201]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BACKEND_ENV, GEMINI_AUTH_TOKENS_URL, open, useProduct } from '../../support/product';

useProduct();

describe('REQ-0201 — the issuance uses configured dependencies with no extra commercial hop', () => {
  it('happy: with issuer and adapter configured, asking for authorization connects the port to the configured adapter', async () => {
    const world = open();
    await world.startVoice();
    const [call] = world.outside.gemini.calls;
    expect([call?.url, call?.apiKey]).toEqual([GEMINI_AUTH_TOKENS_URL, BACKEND_ENV.GEMINI_API_KEY]);
  });

  it('error: in the network trace, the composition root does not show up as an intermediate service', async () => {
    const world = open();
    await world.startVoice();
    expect([
      world.network.calls.map((call) => call.path),
      world.outside.unexpected,
      world.outside.gemini.calls.length,
    ]).toEqual([['/api/voice-token'], [], 1]);
  });
});
