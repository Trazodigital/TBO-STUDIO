/**
 * Software-level test of REQ-0148 (docs/requirements/voz-inicio.md): El _visitante_ inicia voz mediante una pulsación explícita.
 *
 * @sdoc[REQ-0148]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, pause, tokenCalls, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0148 — the visitor starts voice with an explicit press', () => {
  it('happy: pressing the microphone starts the permission check', async () => {
    const world = open();
    const offered = world.page().includes('aria-label="Activar micrófono"');
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect([offered, world.trace[0]]).toEqual([true, 'microphone:grant']);
  });

  it('error: without a microphone press, no authorization is asked for', async () => {
    const world = open();
    await world.visitor.captureAll();
    await pause(300);
    expect([world.trace, tokenCalls(world), world.audio.tracks]).toEqual([[], [], []]);
  });
});
