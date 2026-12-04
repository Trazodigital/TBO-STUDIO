/**
 * Software-level test of REQ-0085 (docs/requirements/voz-inicio.md): La emisión sólo ocurre después del permiso de micrófono.
 *
 * @sdoc[REQ-0085]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the token issuer asks Gemini for is read at the fake Gemini token source, as the real
 *   @google/genai 3.2.0 SDK sends it (`uses`, `expireTime`, `newSessionExpireTime`, and the
 *   constraints that lock llenar_campo in).
 * - A dismissed permission prompt is the microphone double rejecting getUserMedia as a browser
 *   does when the visitor closes the prompt without choosing: a NotAllowedError "Permission
 *   dismissed".
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0085 — the issuance happens only after the microphone permission', () => {
  it('happy: once the permission is granted, it asks the server for a single-use authorization', async () => {
    const world = open();
    await world.startVoice();
    expect([world.trace.slice(0, 2), world.outside.gemini.calls.map((call) => call.body.uses)]).toEqual([
      ['microphone:grant', 'POST /api/voice-token'],
      [1],
    ]);
  });

  it('error: without the permission, it does not contact token-issuer', async () => {
    const world = open();
    world.audio.permission = 'deny';
    await world.visitor.pressMic();
    await recovered(world);
    expect([tokenCalls(world), world.outside.gemini.calls]).toEqual([[], []]);
  });

  it('error: a dismissed permission prompt makes no contact with token-issuer', async () => {
    const world = open();
    world.audio.browser.getUserMedia = () =>
      Promise.reject(new DOMException('Permission dismissed', 'NotAllowedError'));
    await world.visitor.pressMic();
    await recovered(world);
    expect([tokenCalls(world), world.outside.gemini.calls]).toEqual([[], []]);
  });
});
