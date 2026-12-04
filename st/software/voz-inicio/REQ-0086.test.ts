/**
 * Software-level test of REQ-0086 (docs/requirements/voz-inicio.md): El producto no presupone cuotas o expiraciones no verificadas.
 *
 * @sdoc[REQ-0086]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the token issuer asks Gemini for is read at the fake Gemini token source, as the real
 *   @google/genai 3.2.0 SDK sends it (`uses`, `expireTime`, `newSessionExpireTime`, and the
 *   constraints that lock llenar_campo in).
 * - The configured windows are 300 s to start a session and 900 s of credential life (test
 *   data, any valid pair other than one minute).
 * - What the visitor is told on a busy provider is read on the page: it must not attribute the
 *   refusal to a number of sessions; the wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct({ GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '300', GEMINI_TOKEN_EXPIRY_SECONDS: '900' });

describe('REQ-0086 — the product presumes no unverified quota or expiry', () => {
  it('happy: the temporary authorization uses the configured window, not an imposed minute', async () => {
    const world = open();
    const before = Date.now();
    await world.startVoice();
    const body = world.outside.gemini.calls[0]?.body ?? {};
    const startWindow = (Date.parse(String(body.newSessionExpireTime)) - before) / 1000;
    const life = (Date.parse(String(body.expireTime)) - before) / 1000;
    expect([Math.abs(startWindow - 300) < 5, Math.abs(life - 900) < 5]).toEqual([true, true]);
  });

  it('error: when the provider answers 429, it does not attribute it to three sessions', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    const told = world.page().match(/data-voice-error="[^"]*"[^>]*>([^<]*)</)?.[1] ?? '';
    expect([tokenCalls(world)[0]?.answer, told !== '', /\b3\b|tres|sesion/i.test(told)]).toEqual([
      { error: 'provider_busy' },
      true,
      false,
    ]);
  });
});
