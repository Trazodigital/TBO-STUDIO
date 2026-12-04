/**
 * Software-level test of REQ-0055 (docs/requirements/preguntas-proyecto.md): Responder preguntas no envía la _solicitud_.
 *
 * @sdoc[REQ-0055]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, leadCalls, position, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0055 — answering the questions does not send the request', () => {
  it('happy: choosing or skipping an option runs no commercial POST', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'landing');
    await world.visitor.skip();
    await world.visitor.choose('timeline', '1to3');
    await world.visitor.skip();
    expect([leadCalls(world), webhookPosts(world), world.controller.getState().mode]).toEqual([[], [], 'capture']);
  });

  it('error: with no voice session, the manual choice works', async () => {
    const world = await atQuestions();
    await world.visitor.answerQuestions();
    const { values } = world.controller.getState();
    expect([world.live.connects, values.projectType, values.industry, position(world)]).toEqual([
      [],
      BRIEF.projectType,
      BRIEF.industry,
      'message',
    ]);
  });
});
