/**
 * Software-level test of REQ-0094 (docs/requirements/voz-inicio.md): Un error de emisión interrumpe la ruta de conexión.
 *
 * @sdoc[REQ-0094]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { open, recovered, settle, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0094 — an issuance error cuts the connection path', () => {
  it('happy: with the permission granted, an error of the issuer opens no WSS', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    await settle();
    expect([tokenCalls(world)[0]?.status, world.live.connects]).toEqual([503, []]);
  });

  it('error: failing for lack of a microphone, it does not even reach the issuance', async () => {
    const world = open();
    world.audio.permission = 'none';
    await world.visitor.pressMic();
    await recovered(world);
    expect([tokenCalls(world), world.outside.gemini.calls, world.live.connects]).toEqual([[], [], []]);
  });
});
