/**
 * Software-level test of REQ-0084 (docs/requirements/voz-inicio.md): La denegación de micrófono impide solicitar autorización.
 *
 * @sdoc[REQ-0084]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, position, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0084 — a denied microphone prevents asking for authorization', () => {
  it('happy: when the permission is denied or there is no microphone, the lock is released without calling the issuer', async () => {
    const world = open();
    const seen: unknown[] = [];
    for (const permission of ['deny', 'none'] as const) {
      world.audio.permission = permission;
      await world.visitor.pressMic();
      seen.push((await recovered(world)).voiceError);
    }
    expect([seen, tokenCalls(world), world.trace]).toEqual([
      [
        { cause: 'failure', code: 'mic_denied' },
        { cause: 'failure', code: 'mic_unavailable' },
      ],
      [],
      ['microphone:deny', 'microphone:none'],
    ]);
  });

  it('error: going on typing, the manual form stays available', async () => {
    const world = open();
    world.audio.permission = 'deny';
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.fillContact();
    expect([position(world), world.controller.getState().values.name]).toEqual(['email', BRIEF.name]);
  });
});
