/**
 * Software-level test of REQ-0235 (docs/requirements/presentacion.md): Un enlace interno lleva a su sección.
 *
 * @sdoc[REQ-0235]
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
 * - The navbar is the one of a window from 1024 px, where its section links show (REQ-0236); the
 *   navbar is at the top of the first panel, so the visitor presses its links once back there, and
 *   the footer's from the end of the page, as the browser shows them.
 * - The first panel is the top of the page (scroll 0); the browser's own jump to the anchor is
 *   prevented and the page scrolls smoothly instead, then moves the focus to the section (ADR-0018).
 */
import { describe, expect, it } from 'vitest';
import { navOf, openSite, partOf, pressNamed, useProduct, type PageNode, type Site } from '../../support/product';

useProduct();

/** The visitor, scrolled away first, presses the link named `name`; where the page went and the focus. */
async function follow(site: Site, scope: (tree: (PageNode | string)[]) => PageNode, name: string) {
  site.window.drag(name === 'INICIO' || name === 'TBO STUDIO' ? site.window.layout.preguntas.top : 0);
  await site.window.wait(1300);
  const before = site.window.moves.length;
  const { prevented } = pressNamed(site, scope, name);
  return { prevented, moves: site.window.moves.slice(before), focus: site.window.focused.at(-1) };
}

describe('REQ-0235 — an internal link leads to its section', () => {
  it('happy: from the navbar or the footer, INICIO, FORMULARIO & VOZ, VENTAJAS and PREGUNTAS scroll the page to the first panel, the inquiry, advantages and questions', async () => {
    const site = openSite();
    await site.videoResult();
    const { captura, ventajas, preguntas } = site.window.layout;
    const expected = [
      { prevented: true, moves: [{ top: 0, behavior: 'smooth' }], focus: 'inicio' },
      { prevented: true, moves: [{ top: captura.top, behavior: 'smooth' }], focus: 'captura' },
      { prevented: true, moves: [{ top: ventajas.top, behavior: 'smooth' }], focus: 'ventajas' },
      { prevented: true, moves: [{ top: preguntas.top, behavior: 'smooth' }], focus: 'preguntas' },
    ];
    const followed = [];
    for (const scope of [navOf, (tree: (PageNode | string)[]) => partOf(tree, 'footer')]) {
      for (const name of ['INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS'])
        followed.push(await follow(site, scope, name));
    }
    expect(followed).toEqual([...expected, ...expected]);
  });

  it('edge: from the navbar, TBO STUDIO scrolls the page to the first panel', async () => {
    const site = openSite();
    await site.videoResult();
    expect(await follow(site, navOf, 'TBO STUDIO')).toEqual({
      prevented: true,
      moves: [{ top: 0, behavior: 'smooth' }],
      focus: 'inicio',
    });
  });
});
