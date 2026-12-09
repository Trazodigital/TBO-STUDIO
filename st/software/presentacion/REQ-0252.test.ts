/**
 * Software-level test of REQ-0252 (docs/requirements/presentacion.md): El acordeón mantiene abierta como máximo una pregunta.
 *
 * @sdoc[REQ-0252]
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
 * - A question is open when its button says so (aria-expanded) and its answer is shown under it.
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct, type Site } from '../../support/product';

useProduct();

/** The FAQ's questions now: each one's text, whether it is open, and the answer shown under it. */
function questions(site: Site) {
  const preguntas = partOf(site.render(), 'preguntas');
  return findAll([preguntas], (node) => node.type === 'button').map((button) => {
    const answer = findAll(
      [preguntas],
      (node) => node.type === 'p' && node.props.id === button.props['aria-controls'],
    )[0];
    return {
      node: button,
      question: textOf(button),
      open: button.props['aria-expanded'] === true,
      answer: answer && textOf(answer),
    };
  });
}

const openOnes = (site: Site) =>
  questions(site).flatMap((question, index) => (question.open && question.answer ? [index + 1] : []));

describe('REQ-0252 — the accordion keeps at most one question open', () => {
  it('happy: on a freshly opened page, reaching the FAQ, only the first question is open', async () => {
    const site = openSite();
    site.window.drag(site.window.layout.preguntas.top);
    await site.window.wait(200);
    expect(openOnes(site)).toEqual([1]);
  });

  it('happy: with one question open, pressing another opens it and closes the former', () => {
    const site = openSite();
    site.press(questions(site)[3]!.node);
    const fourth = openOnes(site);
    site.press(questions(site)[1]!.node);
    expect([fourth, openOnes(site)]).toEqual([[4], [2]]);
  });

  it('edge: with one question open, pressing it again closes it and none is left open', () => {
    const site = openSite();
    site.press(questions(site)[2]!.node);
    site.press(questions(site)[2]!.node);
    expect([openOnes(site), questions(site).filter((question) => question.answer !== undefined)]).toEqual([[], []]);
  });
});
