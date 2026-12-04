/**
 * Software-level test of REQ-0156 (docs/requirements/voz-cierre.md): La interfaz deja de reproducir audio tras el cierre.
 *
 * @sdoc[REQ-0156]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Playback stopping is seen at the scripted speakers: every audio context is closed (which
 *   stops what it plays) and no chunk starts after the close.
 */
import { describe, expect, it } from 'vitest';
import { ASSISTANT_AUDIO, open, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0156 — the interface stops playing audio after the close', () => {
  it('happy: with assistant audio in the session, turning the microphone off stops playback', async () => {
    const world = open();
    const session = await world.startVoice();
    session.speak(ASSISTANT_AUDIO);
    const playing = world.audio.played;
    await world.visitor.pressMic();
    expect([playing, world.audio.contexts.every((context) => context.closed)]).toEqual([1, true]);
  });

  it('error: with voice closed, late audio is discarded without playing', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.pressMic();
    session.speak(ASSISTANT_AUDIO);
    session.speak(ASSISTANT_AUDIO);
    await settle();
    expect(world.audio.played).toBe(0);
  });
});
