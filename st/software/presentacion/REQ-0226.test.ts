/**
 * Software-level test of REQ-0226 (docs/requirements/presentacion.md): El _centrado automático_ no impide alcanzar el contenido de una sección más alta que la ventana.
 *
 * @sdoc[REQ-0226]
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
 * - The inquiry is 1400 px high in a 1000 px window, and its last button (the microphone) lies at
 *   its end: reaching it is having the end of #captura in view. A press of it starts voice, so the
 *   voice becomes "starting".
 * - A section that stops fitting: advantages (900 px) in a window shrunk to 800 px, and questions
 *   grown from 900 to 1300 px once an answer opens (test data).
 */
import { describe, expect, it } from 'vitest';
import { FITTING, findAll, openSite, partOf, useProduct, type Site } from '../../support/product';

useProduct();

/** The visitor scrolls through `part` in 100 px steps, stopping after each; the page's moves, and what was in view. */
async function readThrough(site: Site, part: 'captura' | 'ventajas' | 'preguntas') {
  const before = site.window.moves.length;
  const rect = () => site.window.layout[part];
  let read = { from: Infinity, to: -Infinity };
  site.window.drag(rect().top);
  await site.window.wait(200);
  while (site.window.y() + site.window.height() < rect().top + rect().height) {
    read = {
      from: Math.min(read.from, site.window.y()),
      to: Math.max(read.to, site.window.y() + site.window.height()),
    };
    site.window.wheel(100);
    await site.window.wait(200);
  }
  read = { from: Math.min(read.from, site.window.y()), to: Math.max(read.to, site.window.y() + site.window.height()) };
  return {
    moves: site.window.moves.slice(before),
    read,
    whole: read.from <= rect().top && read.to >= rect().top + rect().height,
  };
}

describe('REQ-0226 — the automatic centring never keeps the visitor from the content of a section taller than the window', () => {
  it('happy: with the inquiry taller than the window, scrolling to its last button leaves it in view and pressable', async () => {
    const site = openSite();
    await site.videoResult();
    const { moves, whole } = await readThrough(site, 'captura');
    const buttons = findAll([partOf(site.render(), 'captura')], (node) => node.type === 'button');
    site.press(buttons.at(-1)!); // the last button: the microphone, at the end of the section
    expect([
      site.window.layout.captura.height > site.window.height(),
      moves,
      whole,
      site.controller.getState().mode,
    ]).toEqual([true, [], true, 'voice-starting']);
  });

  it('error: a section that stops fitting, as the window shrinks or an answer opens, can be read and reached whole', async () => {
    const shrunk = openSite({ layout: FITTING });
    await shrunk.videoResult();
    shrunk.window.setHeight(800); // advantages, 900 px, no longer fit
    const afterShrinking = await readThrough(shrunk, 'ventajas');
    const opened = openSite({ layout: FITTING });
    await opened.videoResult();
    opened.window.drag(opened.window.layout.preguntas.top - 50);
    await opened.window.wait(200);
    const [second] = findAll([partOf(opened.render(), 'preguntas')], (node) => node.type === 'button').slice(1);
    opened.press(second!);
    opened.window.resize('preguntas', 1300); // the answer opened: the questions no longer fit
    const afterOpening = await readThrough(opened, 'preguntas');
    expect([afterShrinking.moves, afterShrinking.whole, afterOpening.moves, afterOpening.whole]).toEqual([
      [],
      true,
      [],
      true,
    ]);
  });
});
