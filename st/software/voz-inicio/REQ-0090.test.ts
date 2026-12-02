/**
 * Software-level test of REQ-0090 (docs/requirements/voz-inicio.md): La configuración del canal precede a la conversación habilitada.
 *
 * @sdoc[REQ-0090]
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
 * - A failed configuration is the socket closing before setupComplete.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, holdSetup, open, recovered, released, settle, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0090 — configuring the channel comes before the enabled conversation', () => {
  it('happy: with context and instructions configured, llenar_campo is enabled before talking', async () => {
    const world = await atEmail();
    const setup = holdSetup(world);
    await world.visitor.pressMic();
    await waitForState(world.controller, () => world.live.sessions.length === 1).catch(() => undefined);
    await settle();
    const [session] = world.live.sessions;
    const before = [session?.contexts.length, world.controller.getState().mode];
    setup.release();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect([before, session?.contexts.length]).toEqual([[0, 'voice-starting'], 1]);
    expect(JSON.stringify(world.outside.gemini.calls[0]?.body)).toContain('llenar_campo');
  });

  it('error: when the configuration fails, no conversation is enabled without the tool', async () => {
    const world = open();
    holdSetup(world);
    await world.visitor.pressMic();
    await waitForState(world.controller, () => world.live.sessions.length === 1).catch(() => undefined);
    await settle();
    world.live.last().drop();
    const state = await recovered(world);
    expect([
      state.mode,
      world.live.last().contexts,
      world.page().includes('ESCUCHANDO VOZ ACTIVA'),
      released(world),
    ]).toEqual(['capture', [], false, true]);
  });
});
