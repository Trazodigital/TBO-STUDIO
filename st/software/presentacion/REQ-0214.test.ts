/**
 * Software-level test of REQ-0214 (docs/requirements/presentacion.md): La página presenta sus partes en el orden aprobado.
 *
 * @sdoc[REQ-0214]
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
 * - The order the visitor meets the parts in is the document order of the parts the window displays;
 *   no class of the page reorders them (order-*, *-reverse) at any width.
 */
import { describe, expect, it } from 'vitest';
import { classesOf, displayed, findAll, openSite, useProduct, type PageNode } from '../../support/product';

useProduct();

/** The parts of the page as the visitor meets them from top to bottom. */
function parts(tree: (PageNode | string)[]): string[] {
  return findAll(tree, (node) => part(node) !== null).map((node) => part(node)!);
}

function part(node: PageNode): string | null {
  if (node.type === 'nav' && node.props['aria-label'] === 'Principal') return 'navbar';
  if (node.props['data-panel'] !== undefined) return `panel ${Number(node.props['data-panel']) + 1}`;
  if (node.type === 'section' && ['captura', 'ventajas', 'preguntas'].includes(String(node.props.id))) {
    return String(node.props.id);
  }
  if (node.type === 'footer') return 'footer';
  return null;
}

const APPROVED = ['navbar', 'panel 1', 'panel 2', 'panel 3', 'captura', 'ventajas', 'preguntas', 'footer'];

describe('REQ-0214 — the page presents its parts in the approved order', () => {
  it('happy: from top to bottom come the navbar, three narrative panels, the inquiry, advantages, questions and footer', async () => {
    const site = openSite();
    await site.videoResult();
    expect(parts(displayed(site.render(), 1280))).toEqual(APPROVED);
  });

  it('edge: in a window under 1024 px the order is the same', async () => {
    const site = openSite();
    await site.videoResult();
    const tree = displayed(site.render(), 800);
    const reordering = findAll(tree, (node) => classesOf(node).some((name) => /(^|:)(order-|.*-reverse$)/.test(name)));
    expect([parts(tree), reordering.length]).toEqual([APPROVED, 0]);
  });
});
