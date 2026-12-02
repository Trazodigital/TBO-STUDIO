/**
 * Software-level test of REQ-0108 (docs/requirements/voz-campos.md): Una opción aplicada por voz muestra su etiqueta humana.
 *
 * @sdoc[REQ-0108]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 * - A manual conflict on a catalog field is a question the visitor already answered by hand
 *   before the voice proposes another code for it.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, position, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0108 — an option applied by voice shows its human label', () => {
  it('happy: a valid catalog code accepted by voice, with no conflict or after confirming it, stores the code, stacks the label and opens the next question', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    session.toolCall('call-type', 'projectType', 'automation');
    await settle();
    const direct = [
      world.controller.getState().values.projectType,
      position(world),
      world.page().includes('>Automatización con IA</span>'),
    ];
    await world.visitor.choose('budget', 'lt10k');
    session.toolCall('call-budget', 'budget', 'quote');
    await settle();
    await world.visitor.decide('accept');
    const confirmed = [
      world.controller.getState().values.budget,
      position(world),
      world.page().includes('>Prefiero cotizar</span>'),
    ];
    expect([direct, confirmed]).toEqual([
      ['automation', 1, true],
      ['quote', 2, true],
    ]);
  });

  it('error: with a manual conflict not accepted, the proposal is not shown as confirmed', async () => {
    const world = await atQuestions();
    const session = await world.startVoice();
    await world.visitor.choose('projectType', 'landing');
    session.toolCall('call-type', 'projectType', 'webapp');
    await settle();
    await world.visitor.decide('keep');
    const page = world.page();
    expect([
      world.controller.getState().values.projectType,
      page.includes('>Landing Page</span>'),
      page.includes('>Aplicación Web</span>'),
    ]).toEqual(['landing', true, false]);
  });
});
