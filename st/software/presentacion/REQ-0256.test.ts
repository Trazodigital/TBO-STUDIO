/**
 * Software-level test of REQ-0256 (docs/requirements/presentacion.md): Los únicos enlaces externos son los dos perfiles de GitHub del footer.
 *
 * @sdoc[REQ-0256]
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
 * - An external link is a link whose address has a scheme; the whole page is read with the menu
 *   open, so that its links count as well. A legal or social network link is one whose address or
 *   text names a social network, a privacy notice, terms or cookies.
 */
import { describe, expect, it } from 'vitest';
import { findAll, navOf, openSite, partOf, pressNamed, textOf, useProduct, type PageNode } from '../../support/product';

useProduct();

/** Every link of the page, with the menu open too, and whether it lies in the footer. */
function links() {
  const site = openSite();
  const footer = partOf(site.render(), 'footer');
  const inFooter = findAll([footer], (node) => node.type === 'a');
  pressNamed(site, navOf, 'MENU');
  const tree = site.render();
  const all = findAll(tree, (node) => node.type === 'a');
  return { all, inFooter, texts: textOf(tree[0] as PageNode) };
}

describe('REQ-0256 — the only external links are the two GitHub profiles of the footer', () => {
  it('happy: the external links are https://github.com/Trazodigital and https://github.com/MFei8ht, both in the footer', () => {
    const { all, inFooter } = links();
    const external = all.filter((node) => /^[a-z]+:/i.test(String(node.props.href)));
    expect([
      external.map((node) => node.props.href),
      external.every((node) => inFooter.some((link) => link.props.href === node.props.href)),
    ]).toEqual([['https://github.com/Trazodigital', 'https://github.com/MFei8ht'], true]);
  });

  it('edge: no legal or social network link appears', () => {
    const { all, texts } = links();
    const social =
      /(twitter|x\.com|facebook|instagram|linkedin|tiktok|youtube|whatsapp|wa\.me|privacidad|privacy|t[ée]rminos|terms|legal|cookies)/i;
    expect([
      all.filter((node) => social.test(`${String(node.props.href)} ${textOf(node)}`)).map((node) => node.props.href),
      /aviso de privacidad|t[ée]rminos y condiciones|pol[íi]tica de cookies|s[íi]guenos/i.test(texts),
    ]).toEqual([[], false]);
  });
});
