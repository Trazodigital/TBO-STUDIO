/**
 * Software-level test of REQ-0240 (docs/requirements/presentacion.md): MENU y el botón de hamburguesa abren el menú a pantalla completa.
 *
 * @sdoc[REQ-0240]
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
 * - The menu fills the screen as a fixed overlay over the whole window (fixed, inset-0, above the
 *   page); its links appear one after the other when each one's entrance starts later than the one
 *   before.
 */
import { describe, expect, it } from 'vitest';
import {
  classesOf,
  findAll,
  menuOf,
  navOf,
  openSite,
  textOf,
  useProduct,
  type PageNode,
  type Site,
} from '../../support/product';

useProduct();

/** The visitor presses MENU, or the hamburger button. */
function open(site: Site, control: 'MENU' | 'hamburger') {
  const [button] = findAll([navOf(site.render())], (node) => node.type === 'button').filter(
    (node) => (control === 'hamburger') === (node.props['data-nav'] === 'hamburger'),
  );
  site.press(button!);
  return menuOf(site.render());
}

const delay = (node: PageNode) =>
  Number(/ (\d+)ms both$/.exec((node.props.style as { animation?: string } | undefined)?.animation ?? '')?.[1] ?? NaN);

describe('REQ-0240 — MENU and the hamburger button open the full-screen menu', () => {
  it('happy: with the menu closed and no reduced motion, pressing MENU or the hamburger fills the screen with the menu and its links appear one after the other', () => {
    const opened = (['MENU', 'hamburger'] as const).map((control) => {
      const site = openSite({ reducedMotion: false });
      const menu = open(site, control);
      const delays = findAll([menu!], (node) => node.type === 'li').map(delay);
      return {
        fullScreen: ['fixed', 'inset-0', 'z-50'].every((name) => classesOf(menu!).includes(name)),
        staggered: delays.length === 4 && delays.every((value, index) => index === 0 || value > delays[index - 1]!),
      };
    });
    expect(opened).toEqual([
      { fullScreen: true, staggered: true },
      { fullScreen: true, staggered: true },
    ]);
  });

  it('edge: the open menu holds only the brand, the Cerrar button and the links INICIO, FORMULARIO & VOZ, VENTAJAS and PREGUNTAS', () => {
    const site = openSite();
    const menu = open(site, 'MENU')!;
    const controls = findAll([menu], (node) => ['a', 'button'].includes(node.type)).map((node) => textOf(node));
    expect([controls, textOf(menu)]).toEqual([
      ['TBO STUDIO', 'Cerrar', 'INICIO', 'FORMULARIO & VOZ', 'VENTAJAS', 'PREGUNTAS'],
      controls.join(''),
    ]);
  });
});
