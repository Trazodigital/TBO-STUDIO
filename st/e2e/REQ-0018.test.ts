/**
 * End-to-end test of REQ-0018 (docs/requirements/sistema.md): El emisor registra el resultado técnico de emisión.
 *
 * @sdoc[REQ-0018]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY, open, recovered, useProduct } from '../support/product';

useProduct();

describe('REQ-0018 — the issuer records the technical result of the issuance', () => {
  it('happy: when the issuance ends, its technical result is recorded', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    await world.outside.flushBackground();
    const end = world.outside.lokiLines().at(-1);
    expect([end?.component, end?.event, end?.outcome]).toEqual([
      'token-issuer',
      'tbo.voz_inicio.error',
      'provider_busy',
    ]);
  });

  it('error: with the permanent key at hand, the key is not recorded', async () => {
    const world = open();
    await world.startVoice();
    await world.outside.flushBackground();
    const logs = JSON.stringify([world.outside.lokiLines(), world.outside.stdout, world.outside.loki.pushes]);
    expect([logs.includes(GEMINI_API_KEY), logs.includes(world.outside.gemini.issued[0] ?? '-')]).toEqual([
      false,
      false,
    ]);
  });
});
