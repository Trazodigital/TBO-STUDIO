/**
 * Software-level test of REQ-0091 (docs/requirements/voz-inicio.md): El inicio fallido libera los recursos adquiridos.
 *
 * @sdoc[REQ-0091]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A "partial resource" is the microphone and audio opened while the credential request is
 *   still unanswered (st/support/product.ts, openSilentIssuer), released by entering the
 *   review.
 */
import { describe, expect, it } from 'vitest';
import {
  atMessage,
  BRIEF,
  open,
  openSilentIssuer,
  recovered,
  released,
  settle,
  useProduct,
  waitForState,
} from '../../support/product';

useProduct();

describe('REQ-0091 — a failed start releases the acquired resources', () => {
  it('happy: with the microphone obtained, a failed issuance or WSS stops the tracks, the audio and the partial socket and releases the start lock', async () => {
    const issuance = open();
    issuance.outside.gemini.script = 'busy';
    await issuance.visitor.pressMic();
    await recovered(issuance);
    const afterIssuance = [released(issuance), issuance.live.connects.length];
    issuance.outside.gemini.script = 'issue';
    await issuance.startVoice();
    const socket = open();
    socket.live.script = 'refuse';
    await socket.visitor.pressMic();
    await recovered(socket);
    expect([afterIssuance, issuance.controller.getState().mode, released(socket), socket.live.sessions]).toEqual([
      [true, 0],
      'voice-active',
      true,
      [],
    ]);
  });

  it('error: with only a partial resource, it is released and the manual data kept', async () => {
    const world = await atMessage(openSilentIssuer());
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-starting');
    await settle();
    await world.visitor.review();
    expect([released(world), world.audio.tracks.length, world.controller.getState().values]).toEqual([true, 1, BRIEF]);
  });
});
