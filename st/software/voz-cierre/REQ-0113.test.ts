/**
 * Software-level test of REQ-0113 (docs/requirements/voz-cierre.md): El cierre local no promete liberación inmediata de cuota externa.
 *
 * @sdoc[REQ-0113]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A concurrency or quota error of Gemini reaches the browser as a refused handshake (a 429
 *   on the WebSocket) or as a GoAway; what the visitor is told is read on the page, and a
 *   claim that the quota is free again would use words such as "disponible", "libre" or
 *   "liberad"; the wording itself stays open (frontend design D17).
 */
import { describe, expect, it } from 'vitest';
import { atReview, open, recovered, settled, useProduct, type World } from '../../support/product';

useProduct();

const voiceError = (world: World) => world.page().match(/data-voice-error="[^"]*"[^>]*>([^<]*)</)?.[1] ?? '';

describe('REQ-0113 — the local close does not promise an immediate release of the outside quota', () => {
  it('happy: on a concurrency error, closing the local connection does not claim remote availability', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    expect([voiceError(world) !== '', /disponible|libre|liberad/i.test(voiceError(world))]).toEqual([true, false]);
  });

  it('error: while the provider keeps refusing, the visitor continues by hand', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.pressMic();
    await recovered(world);
    await atReview(world);
    await world.visitor.submit();
    expect([world.live.connects.length, (await settled(world)).mode]).toEqual([2, 'accepted']);
  });
});
