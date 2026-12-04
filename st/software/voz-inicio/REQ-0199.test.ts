/**
 * Software-level test of REQ-0199 (docs/requirements/voz-inicio.md): La respuesta de autorización excluye la clave permanente.
 *
 * @sdoc[REQ-0199]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, post, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0199 — the authorization answer leaves out the permanent key', () => {
  it('happy: when the configured issuer answers the browser, it carries only the ephemeral credential or an error', async () => {
    const world = open();
    await world.startVoice();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await recovered(world);
    expect(tokenCalls(world).map((call) => Object.keys(call.answer as object))).toEqual([['token'], ['error']]);
  });

  it('error: a failed answer, inspected, does not hold the permanent key', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    const response = await post(world, '/api/voice-token');
    const text = await response.text();
    expect([
      response.status,
      text.includes(GEMINI_API_KEY),
      [...response.headers.values()].join(' ').includes(GEMINI_API_KEY),
    ]).toEqual([503, false, false]);
  });
});
