/**
 * Software-level test of REQ-0116 (docs/requirements/voz-cierre.md): Volver del _brief_ a _captura_ mantiene la voz cerrada.
 *
 * @sdoc[REQ-0116]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, pause, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0116 — going back from the brief to capture keeps voice closed', () => {
  it('happy: asking to correct keeps the data with the solving orb', async () => {
    const world = await atMessage();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    expect([
      world.controller.getState().values,
      world.page().includes('data-orb="solving"'),
      world.page().includes('data-orb="listening"'),
    ]).toEqual([BRIEF, true, false]);
  });

  it('error: without a microphone press, it asks for no token and connects no WSS', async () => {
    const world = await atMessage();
    await world.startVoice();
    await world.visitor.review();
    await world.visitor.correct();
    await pause(500);
    expect([tokenCalls(world).length, world.live.connects.length, world.audio.tracks.length]).toEqual([1, 1, 1]);
  });
});
