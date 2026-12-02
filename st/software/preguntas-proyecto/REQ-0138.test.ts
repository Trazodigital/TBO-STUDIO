/**
 * Software-level test of REQ-0138 (docs/requirements/preguntas-proyecto.md): El _visitante_ puede omitir las cuatro preguntas de proyecto.
 *
 * @sdoc[REQ-0138]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0138 — the visitor can skip the four project questions', () => {
  it('happy: skipping each question reaches the message with four empty values', async () => {
    const world = await atQuestions();
    for (let skipped = 0; skipped < 4; skipped += 1) await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([position(world), values.projectType, values.budget, values.timeline, values.industry]).toEqual([
      'message',
      '',
      '',
      '',
      '',
    ]);
  });

  it('error: with earlier answers, skipping another does not remove them', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'other');
    await world.visitor.choose('budget', 'quote');
    await world.visitor.skip();
    await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([position(world), values.projectType, values.budget]).toEqual(['message', 'other', 'quote']);
  });

  it('error: skipping budget after answering projectType keeps the projectType answer', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'ecommerce');
    await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([position(world), values.projectType, values.budget]).toEqual([2, 'ecommerce', '']);
  });

  it('error: skipping industry after answering the first three keeps all three answers', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'webapp');
    await world.visitor.choose('budget', 'lt10k');
    await world.visitor.choose('timeline', 'urgent');
    await world.visitor.skip();
    const { values } = world.controller.getState();
    expect([position(world), values.projectType, values.budget, values.timeline, values.industry]).toEqual([
      'message',
      'webapp',
      'lt10k',
      'urgent',
      '',
    ]);
  });
});
