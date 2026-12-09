/**
 * Software-level test of REQ-0237 (docs/requirements/presentacion.md): Por debajo de 1024 px la navbar muestra únicamente TBO STUDIO y el botón de hamburguesa.
 *
 * @sdoc[REQ-0237]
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
 * - What a window of a given width shows is read from the Tailwind classes, as Tailwind 3 defines
 *   them (lg is 1024 px) — st/support/product.ts, displayed.
 * - The hamburger button shows only an icon; it is told by its place in the navbar's markup (data-
 *   nav), its accessible name being open copy (D29).
 */
import { describe, expect, it } from 'vitest';
import { displayed, findAll, menuOf, navOf, openSite, textOf, useProduct } from '../../support/product';

useProduct();

describe('REQ-0237 — under 1024 px the navbar shows only TBO STUDIO and the hamburger button', () => {
  it('happy: in a window of 1023 px or less, the navbar shows TBO STUDIO and the hamburger button, with no section link or MENU', () => {
    const site = openSite();
    const shown = [1023, 375].map((width) =>
      findAll(displayed([navOf(site.render())], width), (node) => ['a', 'button'].includes(node.type)).map((node) =>
        node.props['data-nav'] === 'hamburger' ? 'hamburger' : textOf(node).trim(),
      ),
    );
    expect(shown).toEqual([
      ['TBO STUDIO', 'hamburger'],
      ['TBO STUDIO', 'hamburger'],
    ]);
  });

  it('edge: in a window of 1023 px or less, pressing the hamburger button opens the menu with the four sections', () => {
    const site = openSite();
    const [hamburger] = findAll(
      displayed([navOf(site.render())], 1023),
      (node) => node.props['data-nav'] === 'hamburger',
    );
    site.press(hamburger!);
    const menu = displayed([menuOf(site.render())!], 1023);
    const sections = findAll(
      menu,
      (node) => (node.type === 'a' && node.props.href !== '#inicio') || textOf(node) === 'INICIO',
    )
      .filter((node) => node.type === 'a')
      .map((node) => [textOf(node), node.props.href]);
    expect(sections).toEqual([
      ['INICIO', '#inicio'],
      ['FORMULARIO & VOZ', '#captura'],
      ['VENTAJAS', '#ventajas'],
      ['PREGUNTAS', '#preguntas'],
    ]);
  });
});
