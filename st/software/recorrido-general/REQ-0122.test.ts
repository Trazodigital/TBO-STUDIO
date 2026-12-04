/**
 * Software-level test of REQ-0122 (docs/requirements/recorrido-general.md): Las rutas manual y asistida alimentan la misma _solicitud_.
 *
 * @sdoc[REQ-0122]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, leadCalls, open, recovered, settle, settled, useProduct } from '../../support/product';

useProduct();

describe('REQ-0122 — the manual and assisted routes feed the same request', () => {
  it('happy: typing and voice, alternated, update the same accepted data', async () => {
    const world = open();
    const session = await world.startVoice();
    await world.visitor.type('name', BRIEF.name);
    session.toolCall('call-phone', 'phone', BRIEF.phone);
    await settle();
    await world.visitor.type('company', BRIEF.company);
    await world.visitor.continue();
    session.toolCall('call-email', 'email', BRIEF.email);
    await settle();
    await world.visitor.continue();
    await world.visitor.answerQuestions();
    await world.visitor.type('message', BRIEF.message);
    await world.visitor.review();
    await world.visitor.submit();
    await settled(world);
    expect([world.controller.getState().mode, JSON.parse(leadCalls(world)[0]?.body ?? '{}')]).toEqual([
      'accepted',
      BRIEF,
    ]);
  });

  it('error: when voice fails, the visitor finishes by hand', async () => {
    const world = open();
    world.live.script = 'refuse';
    await world.visitor.pressMic();
    await recovered(world);
    await world.visitor.captureAll();
    await world.visitor.review();
    await world.visitor.submit();
    expect([(await settled(world)).mode, world.live.sessions]).toEqual(['accepted', []]);
  });
});
