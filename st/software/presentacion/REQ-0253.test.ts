/**
 * Software-level test of REQ-0253 (docs/requirements/presentacion.md): Las cinco primeras preguntas frecuentes muestran su texto aprobado.
 *
 * @sdoc[REQ-0253]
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
 * - The glossary mark of "la _captura_ por voz" and the quotation marks « » are not part of the
 *   literal texts. The first question is open at load (REQ-0252), so opening it is reading it as it
 *   is.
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

/** The visitor opens question `number` (the first is open at load) and reads it. */
function opened(number: number) {
  const site = openSite();
  if (!questions(site)[number - 1]!.open) site.press(questions(site)[number - 1]!.node);
  const { question, answer } = questions(site)[number - 1]!;
  return { question, answer };
}

describe('REQ-0253 — the first five FAQ questions show their approved text', () => {
  it('happy: opening question 1 reads «¿Cómo funciona la captura por voz?» and its approved answer', () => {
    expect(opened(1)).toEqual({
      question: '¿Cómo funciona la captura por voz?',
      answer:
        'Pulsa el micrófono y habla. El asistente, basado en Gemini Live, completa el formulario mientras conversas. Si ya escribiste un dato, te pregunta antes de cambiarlo.',
    });
  });

  it('happy: opening question 2 reads «¿Puedo completar la consulta sin usar la voz?» and its approved answer', () => {
    expect(opened(2)).toEqual({
      question: '¿Puedo completar la consulta sin usar la voz?',
      answer: 'Sí. El formulario funciona completo sin micrófono y sin crear una cuenta.',
    });
  });

  it('happy: opening question 3 reads «¿Cómo se protegen mis datos?» and its approved answer', () => {
    expect(opened(3)).toEqual({
      question: '¿Cómo se protegen mis datos?',
      answer:
        'La consulta viaja cifrada por HTTPS y los registros técnicos no incluyen tus datos personales. Si usas la voz, el audio va directamente a Gemini con una credencial temporal de un solo uso.',
    });
  });

  it('happy: opening question 4 reads «¿A dónde llega mi consulta?» and its approved answer', () => {
    expect(opened(4)).toEqual({
      question: '¿A dónde llega mi consulta?',
      answer:
        'Al registro comercial de TBO, después de que la revisas y la confirmas. El sitio no tiene una base de datos propia.',
    });
  });

  it('happy: opening question 5 reads «¿Funciona en el móvil?» and its approved answer', () => {
    expect(opened(5)).toEqual({
      question: '¿Funciona en el móvil?',
      answer: 'Sí, el diseño se adapta a móvil y escritorio. Si el micrófono no está disponible, puedes escribir.',
    });
  });
});
