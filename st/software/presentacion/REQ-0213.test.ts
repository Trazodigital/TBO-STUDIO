/**
 * Software-level test of REQ-0213 (docs/requirements/presentacion.md): La página abre en el primer _panel narrativo_ con la navbar arriba.
 *
 * @sdoc[REQ-0213]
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
 * - The navbar "on top" is the navbar placed at the top of #inicio, over the panels (absolute,
 *   top-0, z-20), as its classes say.
 * - The architecture asks that the address fragment select only one of the four fixed sections; it
 *   is checked here, with the page opened with an address, through the address the browser gives the
 *   page (hash and hashchange).
 */
import { describe, expect, it } from 'vitest';
import { classesOf, navOf, openSite, panelsOf, partOf, textOf, useProduct, type PageNode } from '../../support/product';

useProduct();

/** What the page shows at the top of the window: the shown panel's texts, and the navbar's place. */
function top(tree: (PageNode | string)[]) {
  const inicio = partOf(tree, 'inicio');
  const nav = navOf(tree);
  const [shown] = panelsOf(tree).filter((panel) => panel.visible);
  return {
    panel: shown?.index,
    text: shown === undefined ? '' : textOf(shown.node),
    navInInicio: inicio.children.includes(nav),
    navOnTop: ['absolute', 'top-0', 'z-20'].every((name) => classesOf(nav).includes(name)),
  };
}

describe('REQ-0213 — the page opens on the first narrative panel with the navbar on top', () => {
  it('happy: an address without a section opens the page on the first panel with the navbar on top', async () => {
    const site = openSite({ hash: '' });
    await site.videoResult();
    expect([site.window.y(), site.window.moves, site.window.restoration(), top(site.render())]).toEqual([
      0,
      [],
      'manual',
      { panel: 0, text: 'TBO STUDIOCaptura leads en tiempo real', navInInicio: true, navOnTop: true },
    ]);
  });

  it('edge: while the background video has not loaded, the first panel and the navbar already show over #0D1722', () => {
    const site = openSite({ hash: '' });
    const tree = site.render();
    const [main] = tree as PageNode[];
    expect([
      site.faro.events.filter((event) => event.event === 'tbo.presentacion.end').length,
      (main?.props.style as { backgroundColor?: string }).backgroundColor,
      top(tree),
    ]).toEqual([
      0,
      '#0D1722',
      { panel: 0, text: 'TBO STUDIOCaptura leads en tiempo real', navInInicio: true, navOnTop: true },
    ]);
  });

  it('an address naming one of the four sections opens on it, and any other fragment moves nothing (threat capture T)', () => {
    const named = openSite({ hash: '#ventajas' });
    const moved = [...named.window.moves];
    const site = openSite({ hash: '#footer' });
    const fragments = ['#x"><img src=x onerror=alert(1)>', '#__proto__', '#constructor', '#', '#CAPTURA', '#captura '];
    fragments.forEach((fragment) => site.window.navigate(fragment));
    expect([moved, site.window.moves, site.html().includes('onerror')]).toEqual([
      [{ top: named.window.layout.ventajas.top, behavior: 'instant' }],
      [],
      false,
    ]);
  });
});
