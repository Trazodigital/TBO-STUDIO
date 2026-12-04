/**
 * Software-level test of REQ-0161 (docs/requirements/recorrido-general.md): La autorización integrada no expone la clave permanente.
 *
 * @sdoc[REQ-0161]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0161 — the integrated authorization does not expose the permanent key', () => {
  it('happy: when the server answers the browser, it gives back only the ephemeral credential', async () => {
    const world = open();
    await world.startVoice();
    const [call] = tokenCalls(world);
    expect([call?.status, call?.answer, JSON.stringify(call).includes(GEMINI_API_KEY)]).toEqual([
      200,
      { token: world.outside.gemini.issued[0] },
      false,
    ]);
  });

  it('error: when the issuance fails, the error does not reveal the key', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    const [call] = tokenCalls(world);
    expect([call?.status, call?.answer, JSON.stringify([call, world.page()]).includes(GEMINI_API_KEY)]).toEqual([
      503,
      { error: 'provider_busy' },
      false,
    ]);
  });
});
