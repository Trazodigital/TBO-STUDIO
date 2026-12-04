/**
 * End-to-end test of REQ-0017 (docs/requirements/sistema.md): El navegador separa la telemetría del contenido comercial.
 *
 * @sdoc[REQ-0017]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A technical failure during capture is the voice channel dropping (Gemini Live closing the
 *   socket with code 1011); its error event is the one named tbo.voz_cierre.error.
 * - Technical metadata only means the event carries no key but its name, the requirement, the
 *   correlation id and the outcome code.
 */
import { describe, expect, it } from 'vitest';
import { atReview, BRIEF, eventsOf, open, recovered, settled, useProduct } from '../support/product';

useProduct();

describe('REQ-0017 — the browser keeps telemetry apart from commercial content', () => {
  it('happy: a validation error in capture (an empty name) emits only technical metadata', async () => {
    const world = open();
    await world.visitor.type('phone', BRIEF.phone);
    await world.visitor.continue();
    const [, error] = eventsOf(world.faro.events, 'contacto');
    expect(error && Object.keys(error).sort()).toEqual(['correlation_id', 'event', 'outcome', 'requirement']);
  });

  it('happy: a technical failure during capture (the voice channel dropping) emits an error event with technical metadata only', async () => {
    const world = open();
    const session = await world.startVoice();
    session.drop();
    await recovered(world);
    const errors = world.faro.events.filter((event) => event.event === 'tbo.voz_cierre.error');
    expect(errors.map((event) => Object.keys(event).sort())).toEqual([
      ['correlation_id', 'event', 'outcome', 'requirement'],
    ]);
  });

  it('error: the personal data of the brief does not enter the telemetry', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const telemetry = JSON.stringify(world.faro.events);
    expect(
      [BRIEF.name, BRIEF.phone, BRIEF.company, BRIEF.email, BRIEF.message].filter((value) => telemetry.includes(value)),
    ).toEqual([]);
  });
});
