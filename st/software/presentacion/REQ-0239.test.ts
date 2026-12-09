/**
 * Software-level test of REQ-0239 (docs/requirements/presentacion.md): Los elementos de la navbar aparecen con una entrada escalonada.
 *
 * @sdoc[REQ-0239]
 *
 * Reaches the software only from outside (st/support/product.ts, openSite): the visitor and the
 * browser at the page — its window's scroll, wheel, touch and keys, its document, the <video>, the
 * reduced-motion query and the IntersectionObserver — the two functions over their HTTP interfaces,
 * and Gemini, the lead webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The stack has no browser engine (no DOM test environment; Playwright is not installed): the page
 *   is its own component tree with its effects (openSite), its layout the scripted one
 *   (st/support/product.ts: a 1000 px window, the panel track 3800 px, then the inquiry, advantages,
 *   questions and footer), a smooth scroll is taken as done at once, and what the page shows is read
 *   from the elements it renders, their attributes and their Tailwind classes.
 * - The entrance is the CSS animation each item carries: "one after the other" is each item's delay
 *   later than the one before; "and stay visible" is the animation ending at opacity 1 and keeping
 *   its end (fill mode both). A browser runs it as CSS defines it.
 */
import { describe, expect, it } from 'vitest';
import { findAll, navOf, openSite, textOf, useProduct } from '../../support/product';

useProduct();

describe('REQ-0239 — the navbar items appear with a staggered entrance', () => {
  it('happy: without reduced motion, on opening, the navbar items appear one after the other and stay visible', () => {
    const site = openSite({ reducedMotion: false });
    const tree = site.render();
    const items = findAll([navOf(tree)], (node) => ['a', 'button'].includes(node.type)).filter(
      (node) => (node.props.style as { animation?: string } | undefined)?.animation !== undefined,
    );
    const entrances = items.map((node) => {
      const [, name, duration, delay, fill] =
        /^(\S+) (\d+)ms \S+ (\d+)ms (\S+)$/.exec((node.props.style as { animation: string }).animation) ?? [];
      return { name, duration: Number(duration), delay: Number(delay), fill };
    });
    const keyframes = findAll(tree, (node) => node.type === 'style')
      .map(textOf)
      .join('');
    const delays = entrances.map((entrance) => entrance.delay);
    expect([
      items.map((node) => textOf(node).trim()),
      delays.every((delay, index) => index === 0 || delay > delays[index - 1]!),
      entrances.every(
        (entrance) => entrance.name === 'nav-item-in' && entrance.fill === 'both' && entrance.duration > 0,
      ),
      /@keyframes nav-item-in \{ from \{ opacity: 0;[^}]*\} to \{ opacity: 1;/.test(keyframes),
    ]).toEqual([['TBO STUDIO', 'INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS', 'MENU'], true, true, true]);
  });
});
