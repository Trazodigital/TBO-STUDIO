/**
 * Software-level test of REQ-0228 (docs/requirements/presentacion.md): Con _movimiento reducido_ la página muestra todo su contenido sin animaciones.
 *
 * @sdoc[REQ-0228]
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
 * - Reduced motion is the browser's prefers-reduced-motion query matching, scripted
 *   (it/support/world.ts). "No animated entrance" is no element carrying an animation, no keyframes
 *   on the page and no card waiting hidden (opacity-0, translate, transition); "at once" is the
 *   page's moves being instant ones and the next panel fully shown with no mist, blur or zoom on the
 *   video.
 * - The menu has five links: the brand and the four sections (REQ-0240).
 */
import { describe, expect, it } from 'vitest';
import {
  classesOf,
  FITTING,
  findAll,
  lookOf,
  menuOf,
  navOf,
  openSite,
  panelsOf,
  partOf,
  pressNamed,
  restPoints,
  useProduct,
  type PageNode,
} from '../../support/product';

useProduct();

const animated = (node: PageNode) => (node.props.style as { animation?: string } | undefined)?.animation !== undefined;

describe('REQ-0228 — with reduced motion the page shows all its content without animations', () => {
  it('happy: on opening, the video is paused and texts, links and cards show from the start, with no animated entrance', () => {
    const site = openSite({ reducedMotion: true });
    const tree = site.render();
    const cards = findAll([partOf(tree, 'ventajas')], (node) => node.props['data-card'] !== undefined);
    expect([
      site.video.calls,
      findAll(tree, (node) => node.type === 'style').length,
      findAll(tree, animated).length,
      cards.length,
      cards.filter((card) => classesOf(card).some((name) => /^(opacity-0|translate-y-|transition)/.test(name))).length,
    ]).toEqual([['pause'], 0, 0, 3, 0]);
  });

  it('edge: on a narrative panel, a gesture shows the next panel at once, with no flash, blur of the video or zoom', async () => {
    const site = openSite({ reducedMotion: true });
    site.window.wheel(120);
    const tree = site.render();
    const look = lookOf(tree);
    await site.window.wait(1300);
    expect([
      site.window.moves,
      panelsOf(tree).map((panel) => [panel.visible, panel.opacity]),
      [look.mist, look.blurPx, look.zoom],
    ]).toEqual([
      [{ top: restPoints(site.window)[1], behavior: 'instant' }],
      [
        [false, 0],
        [true, 1],
        [false, 0],
      ],
      [0, 0, 1],
    ]);
  });

  it('edge: pressing an internal link or an arrow shows the destination at once, with no animated scroll', async () => {
    const site = openSite({ reducedMotion: true });
    pressNamed(site, navOf, 'VENTAJAS');
    site.window.drag(restPoints(site.window)[1]!);
    await site.window.wait(1100);
    const shown = panelsOf(site.render()).find((panel) => panel.visible);
    site.press(findAll([shown!.node], (node) => node.type === 'a')[0]!);
    const { ventajas, captura } = site.window.layout;
    expect(site.window.moves).toEqual([
      { top: ventajas.top, behavior: 'instant' },
      { top: captura.top, behavior: 'instant' },
    ]);
  });

  it('edge: when the visitor stops scrolling with a section that fits in the window, the page stays where it was left, with no centring', async () => {
    const site = openSite({ reducedMotion: true, layout: FITTING });
    site.window.drag(site.window.layout.ventajas.top - 100);
    site.window.wheel(-50);
    await site.window.wait(400);
    expect([site.window.moves, site.window.y()]).toEqual([[], site.window.layout.ventajas.top - 150]);
  });

  it('edge: with the menu closed, pressing MENU or the hamburger opens it on the whole screen with every link shown at once', () => {
    const site = openSite({ reducedMotion: true });
    const shown = [];
    for (const name of ['MENU', 'Abrir el menú']) {
      const [control] = findAll([navOf(site.render())], (node) => node.type === 'button').filter(
        (button) => (name === 'MENU') === (button.props['data-nav'] === undefined),
      );
      site.press(control!);
      const menu = menuOf(site.render())!;
      shown.push({
        screen: ['fixed', 'inset-0'].every((cls) => classesOf(menu).includes(cls)),
        links: findAll([menu], (node) => node.type === 'a').length,
        animated: findAll([menu], animated).length,
      });
      pressNamed(site, menuOf, 'Cerrar');
    }
    const whole = { screen: true, links: 5, animated: 0 };
    expect(shown).toEqual([whole, whole]);
  });

  it('edge: the glass cards keep their fixed blur', () => {
    const site = openSite({ reducedMotion: true });
    const tree = site.render();
    const cards = [
      ...findAll([partOf(tree, 'captura')], (node) => ['form', 'voice'].includes(String(node.props['data-card']))),
      ...findAll([partOf(tree, 'ventajas')], (node) => node.props['data-card'] !== undefined),
    ];
    expect([cards.length, cards.every((card) => classesOf(card).includes('backdrop-blur-md'))]).toEqual([5, true]);
  });
});
