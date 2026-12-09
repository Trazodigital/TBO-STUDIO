/**
 * Software-level test of REQ-0254 (docs/requirements/presentacion.md): La sexta pregunta frecuente presenta los servicios de TBO.
 *
 * @sdoc[REQ-0254]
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
 * - The happy case is read with the inquiry filled in, and the edge case with nothing typed, so the
 *   answer is shown the same whatever was captured.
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

const ANSWER =
  'Landing pages, e-commerce, aplicaciones web, rediseños o migraciones y automatización con IA. Si tu proyecto es otro, cuéntanoslo y lo evaluamos.';

describe("REQ-0254 — the sixth FAQ question presents TBO's services", () => {
  it('happy: opening question 6 reads «¿Qué proyectos hace TBO?» and its approved answer', async () => {
    const site = openSite();
    await site.visitor.captureAll();
    site.press(questions(site)[5]!.node);
    const { question, answer } = questions(site)[5]!;
    expect({ question, answer }).toEqual({ question: '¿Qué proyectos hace TBO?', answer: ANSWER });
  });

  it('edge: with no data typed in the inquiry, opening question 6 reads its whole answer', () => {
    const site = openSite();
    site.press(questions(site)[5]!.node);
    expect([
      Object.values(site.controller.getState().values).every((value) => value === ''),
      questions(site)[5]!.answer,
    ]).toEqual([true, ANSWER]);
  });
});
