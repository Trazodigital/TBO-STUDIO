/**
 * Software-level test of REQ-0133 (docs/requirements/recorrido-general.md): La observabilidad del recorrido mantiene separación de receptores.
 *
 * @sdoc[REQ-0133]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, settle, settled, useProduct, type World } from '../../support/product';

useProduct();

/** The whole journey: contact and email by hand, projectType by voice, the rest by hand, review, confirmation. */
async function journey(world: World) {
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  const session = await world.startVoice();
  session.toolCall('call-type', 'projectType', BRIEF.projectType);
  await settle();
  await world.visitor.answerQuestions();
  await world.visitor.type('message', BRIEF.message);
  await world.visitor.review();
  await world.visitor.submit();
  return { session, state: await settled(world) };
}

describe('REQ-0133 — the journey observability keeps the receivers apart', () => {
  it('happy: a technical event goes to Faro from the frontend and to Loki from the backend', async () => {
    const world = open();
    await journey(world);
    await world.outside.flushBackground();
    const lokiComponents = [...new Set(world.outside.lokiLines().map((line) => line.component))];
    expect([
      world.faro.events.length > 0,
      world.faro.events.some((event) => 'component' in event),
      lokiComponents,
    ]).toEqual([true, false, ['token-issuer', 'lead-submitter']]);
    expect(world.network.calls.every((call) => call.path.startsWith('/api/'))).toBe(true);
  });

  it('error: when a commercial record is needed, the events do not stand in for it', async () => {
    const world = open();
    world.outside.webhook.script = 'server-error';
    const { state } = await journey(world);
    await world.outside.flushBackground();
    const telemetry = JSON.stringify([world.faro.events, world.outside.lokiLines()]);
    expect([state.mode, telemetry.includes(BRIEF.email), telemetry.includes(BRIEF.message)]).toEqual([
      'review',
      false,
      false,
    ]);
  });
});
