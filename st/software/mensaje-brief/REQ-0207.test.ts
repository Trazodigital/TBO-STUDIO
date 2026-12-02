/**
 * Software-level test of REQ-0207 (docs/requirements/mensaje-brief.md): La entrada en _revisión_ cierra la voz antes de presentar el _brief_.
 *
 * @sdoc[REQ-0207]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Resources "partially acquired" are those of a voice start still waiting for its
 *   credential: the microphone and audio are open, the token issuer has not answered and no
 *   WSS exists yet.
 */
import { describe, expect, it } from 'vitest';
import {
  atMessage,
  openSilentIssuer,
  released,
  settle,
  snapshotOn,
  useProduct,
  waitForState,
} from '../../support/product';

useProduct();

describe('REQ-0207 — entering the review closes voice before presenting the brief', () => {
  it('happy: with voice active, the message Continuar closes the WSS, the microphone and the audio before rendering the review', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    const atShow = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => [session.closed, released(world)],
    );
    await world.visitor.review();
    expect([atShow(), world.page().includes('TU BRIEF')]).toEqual([[true, true], true]);
  });

  it('error: with resources partially acquired, it releases them too', async () => {
    const world = await atMessage(openSilentIssuer());
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-starting');
    await settle();
    const acquired = world.audio.tracks.length;
    const atShow = snapshotOn(
      world,
      (state) => state.mode === 'review',
      () => released(world),
    );
    await world.visitor.review();
    expect([acquired, atShow(), world.live.connects]).toEqual([1, true, []]);
  });
});
