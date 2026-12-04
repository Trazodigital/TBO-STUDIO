/**
 * Software-level test of REQ-0048 (docs/requirements/preguntas-proyecto.md): Una selección de catálogo avanza sin confirmación adicional.
 *
 * @sdoc[REQ-0048]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The stack has no DOM test environment and Playwright is not installed, so a key or a click
 *   cannot reach the rendered selector: they go through the selector's own published rule,
 *   nextSelectView (what GlassSelect applies on each key and click), over the active
 *   question's catalog in the order REQ-0052 lists it, and a chosen option reaches the journey
 *   as GlassSelect's onChoose does (st/support/product.ts, operateSelector). The page is still
 *   read for what the visitor sees.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, operateSelector, position, settle, useProduct } from '../../support/product';

useProduct();

describe('REQ-0048 — a catalog choice moves on without another confirmation', () => {
  it('happy: an option chosen by click, by Enter, or accepted by voice is stored, its label stacked, and the next question is active at once', async () => {
    const world = await atQuestions();
    const byClick = await operateSelector(world, 'projectType', [
      { kind: 'click-trigger' },
      { kind: 'click-option', index: 2 },
    ]);
    const byEnter = await operateSelector(world, 'budget', [
      { kind: 'key', key: 'Enter' },
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'Enter' },
    ]);
    const session = await world.startVoice();
    session.toolCall('call-timeline', 'timeline', '3to6');
    await settle();
    const { values } = world.controller.getState();
    const page = world.page();
    expect([byClick.open, byEnter.open, values.projectType, values.budget, values.timeline, position(world)]).toEqual([
      false,
      false,
      'webapp',
      '10to20k',
      '3to6',
      3,
    ]);
    expect(
      ['Aplicación Web', '$10,000 – $20,000 MXN', '3 – 6 meses'].filter((label) => page.includes(label)),
    ).toHaveLength(3);
  });

  it('error: with an option chosen or applied by voice and no Continuar pressed, the advance is already done', async () => {
    const world = await atQuestions();
    await world.visitor.choose('projectType', 'landing');
    const session = await world.startVoice();
    session.toolCall('call-budget', 'budget', 'quote');
    await settle();
    expect([position(world), world.page().includes('data-field="timeline"'), world.network.calls.length]).toEqual([
      2,
      true,
      1,
    ]);
  });
});
