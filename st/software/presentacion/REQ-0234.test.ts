/**
 * Software-level test of REQ-0234 (docs/requirements/presentacion.md): Los enlaces internos apuntan únicamente a las cuatro secciones de la página.
 *
 * @sdoc[REQ-0234]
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
 * - An internal link is a link whose address has no scheme (an address of this page); the glossary
 *   mark of #_captura_ is not part of the destination: it is #captura.
 */
import { describe, expect, it } from 'vitest';
import { findAll, menuOf, navOf, openSite, partOf, pressNamed, useProduct, type PageNode } from '../../support/product';

useProduct();

const SECTIONS = ['#inicio', '#captura', '#ventajas', '#preguntas'];

/** The destinations of the internal links (an address of this page) inside `scope`. */
const internal = (scope: PageNode) =>
  findAll([scope], (node) => node.type === 'a' && !/^[a-z]+:/i.test(String(node.props.href))).map((node) =>
    String(node.props.href),
  );

describe('REQ-0234 — the internal links point only to the four sections of the page', () => {
  it('happy: the internal links of the navbar, the menu and the footer point only to #inicio, #captura, #ventajas and #preguntas', () => {
    const site = openSite();
    const nav = internal(navOf(site.render()));
    const footer = internal(partOf(site.render(), 'footer'));
    pressNamed(site, navOf, 'MENU');
    const menu = internal(menuOf(site.render())!);
    const all = [...nav, ...menu, ...footer];
    expect([
      [nav.length, menu.length, footer.length],
      all.filter((href) => !SECTIONS.includes(href)),
      SECTIONS.every((section) => all.includes(section)),
    ]).toEqual([[5, 5, 4], [], true]);
  });

  it('edge: each of those destinations exists exactly once', () => {
    const site = openSite();
    pressNamed(site, navOf, 'MENU');
    const ids = findAll(site.render(), (node) => node.props.id !== undefined).map(
      (node) => `#${String(node.props.id)}`,
    );
    const html = site.html();
    expect(
      SECTIONS.map((section) => [
        ids.filter((id) => id === section).length,
        html.split(`id="${section.slice(1)}"`).length - 1,
      ]),
    ).toEqual([
      [1, 1],
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
  });
});
