/**
 * Software-level test of REQ-0160 (docs/requirements/recorrido-general.md): El recorrido completo funciona sin iniciar voz.
 *
 * @sdoc[REQ-0160]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atReview, open, recovered, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0160 — the whole journey works without starting voice', () => {
  it('happy: completed by hand, it reaches an acceptance or a recovery answer', async () => {
    const accepted = await atReview();
    await accepted.visitor.submit();
    const acceptance = (await settled(accepted)).lastOutcome;
    const failed = await atReview();
    failed.outside.webhook.script = 'server-error';
    await failed.visitor.submit();
    expect([acceptance, (await settled(failed)).lastOutcome, accepted.live.connects]).toEqual([
      { kind: 'accepted' },
      { kind: 'failed', status: 502 },
      [],
    ]);
  });

  it('error: with Gemini unavailable, the manual route is not blocked', async () => {
    const world = open();
    world.outside.gemini.script = 'busy';
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await atReview(world);
    await world.visitor.submit();
    expect((await settled(world)).mode).toBe('accepted');
  });
});
