/**
 * Software-level test of REQ-0119 (docs/requirements/voz-cierre.md): La nueva sesión recibe el contexto previamente capturado.
 *
 * @sdoc[REQ-0119]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, useProduct } from '../../support/product';

useProduct();

describe('REQ-0119 — the new session gets the context captured before', () => {
  it('happy: when the new session is ready, the context carries the earlier fields without overwriting them', async () => {
    const world = await atEmail();
    await world.startVoice();
    await world.visitor.pressMic();
    const next = await world.startVoice();
    const context = next.contexts[0]?.turns[0]?.parts[0]?.text ?? '';
    const { values } = world.controller.getState();
    expect([
      context.includes(`name: ${BRIEF.name}`),
      context.includes(`company: ${BRIEF.company}`),
      values.name,
      values.company,
    ]).toEqual([true, true, BRIEF.name, BRIEF.company]);
  });

  it('error: the telemetry it emits does not carry those values', async () => {
    const world = await atEmail();
    await world.startVoice();
    await world.visitor.pressMic();
    await world.startVoice();
    const telemetry = JSON.stringify([world.faro.events, world.faro.metas]);
    expect([BRIEF.name, BRIEF.phone, BRIEF.company].filter((value) => telemetry.includes(value))).toEqual([]);
  });
});
