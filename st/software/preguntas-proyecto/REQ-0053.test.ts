/**
 * Software-level test of REQ-0053 (docs/requirements/preguntas-proyecto.md): Las preguntas respetan el orden de proyecto acordado.
 *
 * @sdoc[REQ-0053]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0053 — the questions follow the agreed project order', () => {
  it('happy: confirming or skipping each question goes through projectType, budget, timeline, industry and message', async () => {
    const world = await atQuestions();
    const seen = [world.page().match(/data-field="(\w+)"/)?.[1]];
    await world.visitor.choose('projectType', 'landing');
    seen.push(world.page().match(/data-field="(\w+)"/)?.[1]);
    await world.visitor.skip();
    seen.push(world.page().match(/data-field="(\w+)"/)?.[1]);
    await world.visitor.choose('timeline', 'flexible');
    seen.push(world.page().match(/data-field="(\w+)"/)?.[1]);
    await world.visitor.choose('industry', 'tech');
    expect([...seen, position(world)]).toEqual(['projectType', 'budget', 'timeline', 'industry', 'message']);
  });

  it('edge: skipping industry opens the message all the same', async () => {
    const world = await atQuestions();
    await world.visitor.answerQuestions({ ...BRIEF, industry: '' });
    expect([position(world), world.page().includes('name="message"')]).toEqual(['message', true]);
  });

  it('happy: skipping every question still shows them in the order projectType, budget, timeline, industry, message', async () => {
    const world = await atQuestions();
    const seen = [world.page().match(/data-field="(\w+)"/)?.[1]];
    for (let skipped = 0; skipped < 3; skipped += 1) {
      await world.visitor.skip();
      seen.push(world.page().match(/data-field="(\w+)"/)?.[1]);
    }
    await world.visitor.skip();
    expect([...seen, position(world)]).toEqual(['projectType', 'budget', 'timeline', 'industry', 'message']);
  });
});
