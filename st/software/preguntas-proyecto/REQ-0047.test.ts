/**
 * Software-level test of REQ-0047 (docs/requirements/preguntas-proyecto.md): El selector admite las interacciones de teclado acordadas.
 *
 * @sdoc[REQ-0047]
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
import { atQuestions, operateSelector, useProduct } from '../../support/product';

useProduct();

describe('REQ-0047 — the selector takes the agreed keyboard interactions', () => {
  it('happy: a click, Enter, Space or ArrowDown opens the list, and the arrows move without wrapping', async () => {
    const world = await atQuestions();
    const shownClosed = world.page().includes('aria-expanded="false"');
    const openers = [
      { kind: 'click-trigger' },
      { kind: 'key', key: 'Enter' },
      { kind: 'key', key: ' ' },
      { kind: 'key', key: 'ArrowDown' },
    ] as const;
    const opened = await Promise.all(openers.map((input) => operateSelector(world, 'projectType', [input])));
    const down = Array.from({ length: 9 }, () => ({ kind: 'key', key: 'ArrowDown' }) as const);
    const atBottom = await operateSelector(world, 'projectType', [{ kind: 'click-trigger' }, ...down]);
    const atTop = await operateSelector(world, 'projectType', [{ kind: 'key', key: 'ArrowUp' }], {
      open: true,
      highlighted: 0,
    });
    expect([shownClosed, opened.every((view) => view.open && view.highlighted === 0)]).toEqual([true, true]);
    expect([atBottom, atTop]).toEqual([
      { open: true, highlighted: 5 },
      { open: true, highlighted: 0 },
    ]);
  });

  it('error: Escape or a mousedown outside closes the list without changing the data or the question', async () => {
    const world = await atQuestions();
    const before = world.controller.getState();
    const escaped = await operateSelector(world, 'projectType', [
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'ArrowDown' },
      { kind: 'key', key: 'Escape' },
    ]);
    const outside = await operateSelector(world, 'projectType', [
      { kind: 'click-trigger' },
      { kind: 'mousedown-outside' },
    ]);
    expect([escaped.open, outside.open, world.controller.getState()]).toEqual([false, false, before]);
  });
});
