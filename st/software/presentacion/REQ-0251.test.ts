/**
 * Software-level test of REQ-0251 (docs/requirements/presentacion.md): La sección de preguntas frecuentes muestra únicamente su título y el acordeón.
 *
 * @sdoc[REQ-0251]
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
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct } from '../../support/product';

useProduct();

describe('REQ-0251 — the FAQ section shows only its title and the accordion', () => {
  it('happy: the FAQ holds the title Preguntas frecuentes and six questions', () => {
    const site = openSite();
    const preguntas = partOf(site.render(), 'preguntas');
    const questions = findAll(
      [preguntas],
      (node) => node.type === 'button' && node.props['aria-expanded'] !== undefined,
    );
    const answers = findAll([preguntas], (node) => node.type === 'p');
    expect([
      findAll([preguntas], (node) => node.type === 'h2').map(textOf),
      questions.length,
      textOf(preguntas),
    ]).toEqual([
      ['Preguntas frecuentes'],
      6,
      ['Preguntas frecuentes', textOf(questions[0]!), ...answers.map(textOf), ...questions.slice(1).map(textOf)].join(
        '',
      ),
    ]);
  });

  it('edge: Claridad Total does not appear in the FAQ', () => {
    const site = openSite();
    expect([
      textOf(partOf(site.render(), 'preguntas')).includes('Claridad Total'),
      site.html().includes('Claridad Total'),
    ]).toEqual([false, false]);
  });
});
