/**
 * Software-level test of REQ-0149 (docs/requirements/voz-inicio.md): La interfaz muestra voz activa únicamente con sesión lista.
 *
 * @sdoc[REQ-0149]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A Live session "still configuring" is one whose setupComplete Gemini has not sent yet; the
 *   scripted Gemini Live holds it until the test releases it (st/support/product.ts,
 *   holdSetup).
 */
import { describe, expect, it } from 'vitest';
import { holdSetup, open, recovered, settle, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0149 — the interface shows active voice only with a ready session', () => {
  it('happy: once the configuration is confirmed ready, it shows ESCUCHANDO VOZ ACTIVA', async () => {
    const world = open();
    const setup = holdSetup(world);
    await world.visitor.pressMic();
    await waitForState(world.controller, () => world.live.sessions.length === 1).catch(() => undefined);
    await settle();
    const before = world.page().includes('ESCUCHANDO VOZ ACTIVA');
    setup.release();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect([before, world.page().includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([false, true]);
  });

  it('error: when the start fails, it shows solving', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    const page = world.page();
    expect([page.includes('data-orb="solving"'), page.includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([true, false]);
  });
});
