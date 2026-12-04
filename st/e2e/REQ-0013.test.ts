/**
 * End-to-end test of REQ-0013 (docs/requirements/sistema.md): La voz establece un canal directo entre navegador y proveedor.
 *
 * @sdoc[REQ-0013]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, open, recovered, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0013 — voice opens a direct channel between the browser and the provider', () => {
  it('happy: with a valid ephemeral credential, the WSS goes straight to the provider', async () => {
    const world = open();
    const session = await world.startVoice();
    world.audio.speak();
    expect([world.live.connects, session.audio.length, world.network.calls.map((call) => call.path)]).toEqual([
      [{ apiKey: world.outside.gemini.issued[0], apiVersion: 'v1beta' }],
      1,
      ['/api/voice-token'],
    ]);
  });

  it('error: when the WSS fails, no own audio proxy is required', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await atReview(world);
    await world.visitor.submit();
    await settled(world);
    expect([world.network.calls.map((call) => call.path), world.outside.unexpected]).toEqual([
      ['/api/voice-token', '/api/lead'],
      [],
    ]);
  });
});
