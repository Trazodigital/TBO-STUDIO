/**
 * Software-level test of REQ-0259 (docs/requirements/presentacion.md): El footer contiene únicamente los elementos aprobados.
 *
 * @sdoc[REQ-0259]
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
 * - The current year is the visitor's clock's (D27), the same clock the test reads. The GitHub links
 *   are named by their visible text, GitHub Trazodigital and GitHub MFei8ht. The status pill would
 *   read a state such as "operando", "Operativo", "Online" or "Estado".
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, textOf, useProduct } from '../../support/product';

useProduct();

/** The footer's texts, each element with text of its own, in order. */
function footer() {
  const site = openSite();
  const node = partOf(site.render(), 'footer');
  return {
    texts: findAll([node], (each) =>
      each.children.some((child) => typeof child === 'string' && child.trim() !== ''),
    ).map(textOf),
    whole: textOf(node),
  };
}

describe('REQ-0259 — the footer holds only the approved elements', () => {
  it('happy: with the footer in view, it holds TBO STUDIO, its line, the links to the four sections, the copyright and the two GitHub links', () => {
    const { texts } = footer();
    expect(texts).toEqual([
      'TBO STUDIO',
      'Cuéntanos tu proyecto, por escrito o por voz.',
      'INICIO',
      'FORMULARIO & VOZ',
      'VENTAJAS',
      'PREGUNTAS',
      `© ${new Date().getFullYear()} TBO STUDIO — Trazodigital. Todos los derechos reservados.`,
      'GitHub Trazodigital',
      'GitHub MFei8ht',
    ]);
  });

  it('happy: with the footer in view, the copyright says © with the current year, TBO STUDIO — Trazodigital. Todos los derechos reservados.', () => {
    const { texts } = footer();
    expect(texts.filter((text) => text.startsWith('©'))).toEqual([
      `© ${new Date().getFullYear()} TBO STUDIO — Trazodigital. Todos los derechos reservados.`,
    ]);
  });

  it('edge: the green status pill and the Solución, Arquitectura and Legal columns do not appear', () => {
    const { whole } = footer();
    expect(
      ['Solución', 'Arquitectura', 'Legal', 'operando', 'Operativo', 'Online', 'Estado'].filter((word) =>
        whole.includes(word),
      ),
    ).toEqual([]);
  });
});
