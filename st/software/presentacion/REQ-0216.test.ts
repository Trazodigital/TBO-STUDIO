/**
 * Software-level test of REQ-0216 (docs/requirements/presentacion.md): El video de fondo se reproduce en bucle, sin sonido y a velocidad 0.34 detrás de toda la página.
 *
 * @sdoc[REQ-0216]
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
 * - The browser plays a <video> with the loop attribute again from its start at its playbackRate,
 *   and a muted one without sound; the clip's end is the browser starting the loop again (a new
 *   playing event).
 * - "Behind the whole page" is the video's backdrop fixed to the window (fixed inset-0, z-0) under
 *   every part of the page (relative, z-10): it stays in the window whatever the scroll.
 */
import { describe, expect, it } from 'vitest';
import { bottomOf, classesOf, findAll, openSite, partOf, useProduct, type PageNode } from '../../support/product';

useProduct();

const videoOf = (tree: (PageNode | string)[]) => findAll(tree, (node) => node.type === 'video')[0];

describe('REQ-0216 — the background video plays in a loop, muted and at 0.34 speed behind the whole page', () => {
  it('happy: in a browser that lets it play, the video plays muted at 0.34 speed when the page opens', async () => {
    const site = openSite({ video: 'plays' });
    await site.videoResult();
    const video = videoOf(site.render());
    expect([
      video?.props.muted,
      site.video.calls,
      site.video.playbackRate,
      site.faro.events.filter((event) => event.event === 'tbo.presentacion.end').length,
    ]).toEqual([true, ['play'], 0.34, 1]);
  });

  it('edge: at its end the video starts again at 0.34 speed', async () => {
    const site = openSite({ video: 'plays' });
    await site.videoResult();
    site.video.fire('playing'); // the browser starts the loop again
    const video = videoOf(site.render());
    expect([video?.props.loop, site.video.defaultPlaybackRate, site.video.playbackRate, site.video.calls]).toEqual([
      true,
      0.34,
      0.34,
      ['play'],
    ]);
  });

  it('edge: with the page gone through down to the footer, the video stays behind the content', async () => {
    const site = openSite({ video: 'plays' });
    await site.videoResult();
    site.window.key('End');
    await site.window.wait(200);
    const tree = site.render();
    const [main] = tree as PageNode[];
    const [backdrop] = main!.children as PageNode[];
    const content = [
      partOf(tree, 'inicio'),
      partOf(tree, 'captura'),
      partOf(tree, 'ventajas'),
      partOf(tree, 'preguntas'),
      partOf(tree, 'footer'),
    ];
    expect([
      site.window.y() === bottomOf(site.window),
      findAll([backdrop!], (node) => node.type === 'video').length,
      ['fixed', 'inset-0', 'z-0'].every((name) => classesOf(backdrop!).includes(name)),
      content.every((part) => classesOf(part).includes('relative') && classesOf(part).includes('z-10')),
      site.video.calls,
    ]).toEqual([true, 1, true, true, ['play']]);
  });
});
