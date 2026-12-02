/**
 * Software-level test of REQ-0083 (docs/requirements/voz-inicio.md): El inicio de voz bloquea activaciones concurrentes.
 *
 * @sdoc[REQ-0083]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, tokenCalls, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0083 — the voice start blocks concurrent activations', () => {
  it('happy: pressing the microphone marks the start pending before asking for the permission', async () => {
    const world = open();
    const ask = world.audio.browser.getUserMedia.bind(world.audio.browser);
    const modes: string[] = [];
    world.audio.browser.getUserMedia = (constraints) => {
      modes.push(world.controller.getState().mode);
      return ask(constraints);
    };
    await world.startVoice();
    expect(modes).toEqual(['voice-starting']);
  });

  it('error: pressing again during the start asks for no other ephemeral credential', async () => {
    const world = open();
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect([tokenCalls(world).length, world.outside.gemini.calls.length, world.live.connects.length]).toEqual([
      1, 1, 1,
    ]);
  });
});
