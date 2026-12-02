/**
 * Software-level test of REQ-0089 (docs/requirements/voz-inicio.md): La voz sólo se habilita con sesión configurada.
 *
 * @sdoc[REQ-0089]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A Live session "still configuring" is one whose setupComplete Gemini has not sent yet; the
 *   scripted Gemini Live holds it until the test releases it (st/support/product.ts,
 *   holdSetup).
 * - What the token issuer asks Gemini for is read at the fake Gemini token source, as the real
 *   @google/genai 3.2.0 SDK sends it (`uses`, `expireTime`, `newSessionExpireTime`, and the
 *   constraints that lock llenar_campo in).
 */
import { describe, expect, it } from 'vitest';
import { atEmail, holdSetup, open, settle, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0089 — voice is enabled only with a configured session', () => {
  it('happy: with the session ready and the earlier context given, the tool enabled, it shows listening and lets the visitor talk', async () => {
    const world = await atEmail();
    const session = await world.startVoice();
    const page = world.page();
    world.audio.speak();
    expect([
      page.includes('ESCUCHANDO VOZ ACTIVA'),
      page.includes('data-orb="listening"'),
      session.contexts.length,
      session.audio.length,
    ]).toEqual([true, true, 1, 1]);
    expect(JSON.stringify(world.outside.gemini.calls[0]?.body)).toContain('llenar_campo');
  });

  it('error: while the voice connection is still being configured, ESCUCHANDO VOZ ACTIVA is not shown', async () => {
    const world = open();
    holdSetup(world);
    await world.visitor.pressMic();
    await waitForState(world.controller, () => world.live.sessions.length === 1, 2000).catch(() => undefined);
    await settle();
    const page = world.page();
    expect([
      world.live.sessions.length,
      world.controller.getState().mode,
      page.includes('ESCUCHANDO VOZ ACTIVA'),
      page.includes('data-orb="listening"'),
    ]).toEqual([1, 'voice-starting', false, false]);
  });
});
