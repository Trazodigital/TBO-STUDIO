/**
 * Software-level test of REQ-0051 (docs/requirements/preguntas-proyecto.md): Abrir o cerrar el selector no confirma una respuesta.
 *
 * @sdoc[REQ-0051]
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
import { atQuestions, operateSelector, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0051 — opening or closing the selector confirms no answer', () => {
  it('happy: opened and closed without choosing, the same question stays', async () => {
    const world = await atQuestions();
    const before = world.controller.getState();
    await operateSelector(world, 'projectType', [{ kind: 'click-trigger' }, { kind: 'click-trigger' }]);
    await operateSelector(world, 'projectType', [
      { kind: 'key', key: 'Enter' },
      { kind: 'key', key: 'Tab' },
    ]);
    expect([world.controller.getState(), position(world)]).toEqual([before, 0]);
  });

  it('edge: an explicit skip moves on by skipping, not by opening', async () => {
    const world = await atQuestions();
    await operateSelector(world, 'projectType', [{ kind: 'click-trigger' }, { kind: 'key', key: 'Escape' }]);
    const opened = position(world);
    await world.visitor.skip();
    expect([opened, position(world), world.controller.getState().values.projectType]).toEqual([0, 1, '']);
  });
});
