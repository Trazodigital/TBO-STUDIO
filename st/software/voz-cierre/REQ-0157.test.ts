/**
 * Software-level test of REQ-0157 (docs/requirements/voz-cierre.md): Una reconexión manual obtiene una autorización nueva.
 *
 * @sdoc[REQ-0157]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0157 — a manual reconnection gets a new authorization', () => {
  it('happy: with the earlier voice closed, pressing the microphone with the permission granted asks for a new ephemeral credential', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    await world.startVoice();
    expect([tokenCalls(world).map((call) => call.status), world.outside.gemini.issued.length]).toEqual([[200, 200], 2]);
  });

  it('error: when the permission is denied, it asks for no token', async () => {
    const world = open();
    await world.startVoice();
    await world.visitor.pressMic();
    world.audio.permission = 'deny';
    await world.visitor.pressMic();
    const state = await recovered(world);
    expect([state.voiceError, tokenCalls(world).length]).toEqual([{ cause: 'failure', code: 'mic_denied' }, 1]);
  });
});
