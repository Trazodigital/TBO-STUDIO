/**
 * Software-level test of REQ-0151 (docs/requirements/voz-inicio.md): La voz se conecta sin atravesar un proxy de audio propio.
 *
 * @sdoc[REQ-0151]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, position, recovered, useProduct } from '../../support/product';

useProduct();

describe('REQ-0151 — voice connects without crossing an own audio proxy', () => {
  it('happy: with a valid token, opening the channel connects the browser and Gemini directly', async () => {
    const world = open();
    const session = await world.startVoice();
    world.audio.speak();
    expect([session.apiKey, session.model, session.audio.length, world.network.calls.map((call) => call.path)]).toEqual(
      [world.outside.gemini.issued[0], 'gemini-3.8-live', 1, ['/api/voice-token']],
    );
  });

  it('error: when the channel fails, the manual route is kept', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.fillContact();
    expect([position(world), world.network.calls.map((call) => call.path)]).toEqual(['email', ['/api/voice-token']]);
  });
});
