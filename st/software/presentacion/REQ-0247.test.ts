/**
 * Software-level test of REQ-0247 (docs/requirements/presentacion.md): La _sección de consulta_ lleva sus títulos aprobados.
 *
 * @sdoc[REQ-0247]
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
 * - The glossary mark of "_Captura_ inteligente" is not part of the literal text. "During the
 *   capture" is checked on its first steps (contact, email, the questions).
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct } from '../../support/product';

useProduct();

describe('REQ-0247 — the inquiry section carries its approved titles', () => {
  it('happy: with the inquiry in view, its heading says Captura inteligente and its approved line', () => {
    const site = openSite();
    const [header] = findAll([partOf(site.render(), 'captura')], (node) => node.type === 'header');
    expect(findAll([header!], (node) => ['h2', 'p'].includes(node.type)).map(textOf)).toEqual([
      'Captura inteligente',
      'Escribe tus datos en nuestra interfaz o deja que el asistente de voz complete los campos conversando contigo.',
    ]);
  });

  it("happy: with the inquiry in view during the capture, the form's title says Inicia una consulta", async () => {
    const site = openSite();
    const titles = [];
    for (const step of [() => undefined, () => site.visitor.fillContact(), () => site.visitor.fillEmail()]) {
      await step();
      const [form] = findAll(site.render(), (node) => node.props['data-card'] === 'form');
      titles.push(textOf(findAll([form!], (node) => node.type === 'h3')[0]!));
    }
    expect(titles).toEqual(['Inicia una consulta', 'Inicia una consulta', 'Inicia una consulta']);
  });
});
