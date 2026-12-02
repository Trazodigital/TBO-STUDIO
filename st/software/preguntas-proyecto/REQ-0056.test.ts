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
 * - The last two tests observe the page's own selector instead: its trigger, keys and the skip
 *   button are the handlers the page's component tree renders, called in turn, the page rendered
 *   again after each (st/support/product.ts, livePage); the highlight is the option the open list
 *   marks aria-selected, and the reset is the selector's own on the next question. Real DOM focus
 *   and the native keyboard are not exercised (no browser runner in the stack).
 */
import { describe, expect, it } from 'vitest';
import {
  atQuestions,
  findAll,
  livePage,
  operateSelector,
  settle,
  textOf,
  useProduct,
  type PageNode,
  type World,
} from '../../support/product';

useProduct();

/** The visitor on the page's own selector: its handlers, read from the page rendered now. */
function onPage(world: World) {
  const page = livePage(world);
  const find = (predicate: (node: PageNode) => boolean) => findAll(page.render(), predicate);
  const trigger = () => find((node) => node.props.role === 'combobox')[0];
  return {
    question: () => find((node) => node.props['data-field'] !== undefined)[0]?.props['data-field'],
    expanded: () => trigger()?.props['aria-expanded'],
    listShown: () => find((node) => node.props.role === 'listbox').length > 0,
    /** The index of the option the open list highlights, -1 when none. */
    highlighted: () => find((node) => node.props.role === 'option').findIndex((node) => node.props['aria-selected']),
    open: () => (trigger()?.props.onClick as () => void)(),
    press: (key: string) =>
      (trigger()?.props.onKeyDown as (event: unknown) => void)({ key, preventDefault: () => undefined }),
    skip: () =>
      (
        find((node) => node.type === 'button' && /Prefiero no decir/.test(textOf(node)))[0]?.props.onClick as () => void
      )(),
  };
}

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

  it('happy: skipping with an option highlighted on the page closes the list and resets the highlight', async () => {
    const selector = onPage(await atQuestions());
    selector.open();
    selector.press('ArrowDown');
    selector.press('ArrowDown');
    const before = [selector.question(), selector.listShown(), selector.highlighted()];
    selector.skip();
    await settle();
    const after = [selector.question(), selector.expanded(), selector.listShown()];
    selector.open();
    expect([before, after, selector.highlighted()]).toEqual([['projectType', true, 2], ['budget', false, false], 0]);
  });

  it('edge: with the third option highlighted and chosen on the previous question, the next one does not open with its third option highlighted', async () => {
    const selector = onPage(await atQuestions());
    selector.open();
    selector.press('ArrowDown');
    selector.press('ArrowDown');
    const before = selector.highlighted();
    selector.press('Enter');
    await settle();
    const after = [selector.question(), selector.expanded(), selector.listShown()];
    selector.open();
    expect([before, after, selector.highlighted()]).toEqual([2, ['budget', false, false], 0]);
  });
});
