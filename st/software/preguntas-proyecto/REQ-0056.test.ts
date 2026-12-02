/**
 * Software-level test of REQ-0056 (docs/requirements/preguntas-proyecto.md): El selector reinicia su estado al cambiar de pregunta.
 *
 * @sdoc[REQ-0056]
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
 * - What the visitor sees of a reset selector is a closed list showing no chosen option
 *   ("Selecciona una opción") on the next question.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, operateSelector, useProduct } from '../../support/product';

useProduct();

describe('REQ-0056 — the selector resets when the question changes', () => {
  it('happy: choosing or skipping with an option highlighted closes the list and the next question starts closed', async () => {
    const world = await atQuestions();
    await operateSelector(world, 'projectType', [
      { kind: 'click-trigger' },
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'Enter' },
    ]);
    const afterChoice = world.page();
    await world.visitor.skip();
    const afterSkip = world.page();
    expect([
      afterChoice.includes('data-field="budget"'),
      afterChoice.includes('role="listbox"'),
      afterChoice.includes('aria-expanded="false"'),
    ]).toEqual([true, false, true]);
    expect([afterSkip.includes('data-field="timeline"'), afterSkip.includes('role="listbox"')]).toEqual([true, false]);
  });

  it('edge: the option active on the previous question is not inherited by the next one', async () => {
    const world = await atQuestions();
    await operateSelector(world, 'projectType', [
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'Enter' },
    ]);
    const next = world.page().match(/data-field="budget"[\s\S]*?role="combobox"[^>]*>([^<]*)</)?.[1];
    expect([world.controller.getState().values.projectType, world.controller.getState().values.budget, next]).toEqual([
      'webapp',
      '',
      'Selecciona una opción',
    ]);
  });
});
