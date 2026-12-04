/**
 * Software-level test of REQ-0109 (docs/requirements/voz-cierre.md): El cierre de voz libera los recursos locales.
 *
 * @sdoc[REQ-0109]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Resources "partially acquired" are those of a voice start still waiting for its
 *   credential: the microphone and audio are open, the token issuer has not answered and no
 *   WSS exists yet (st/support/product.ts, openSilentIssuer).
 */
import { describe, expect, it } from 'vitest';
import { atMessage, openSilentIssuer, released, settle, useProduct, waitForState } from '../../support/product';

useProduct();

describe('REQ-0109 — closing voice releases the local resources', () => {
  it('happy: turning the microphone off or entering the review closes the WSS, stops the tracks and the audio, and shows solving', async () => {
    const off = await atMessage();
    const first = await off.startVoice();
    await off.visitor.pressMic();
    const offShown = [first.closed, released(off), off.page().includes('data-orb="solving"')];
    const review = await atMessage();
    const second = await review.startVoice();
    await review.visitor.review();
    expect([offShown, [second.closed, released(review), review.page().includes('data-orb="solving"')]]).toEqual([
      [true, true, true],
      [true, true, true],
    ]);
  });

  it('error: with no WSS yet, the resources present are released all the same', async () => {
    const world = await atMessage(openSilentIssuer());
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-starting');
    await settle();
    const opened = world.audio.tracks.length;
    await world.visitor.review();
    expect([opened, released(world), world.live.connects]).toEqual([1, true, []]);
  });
});
