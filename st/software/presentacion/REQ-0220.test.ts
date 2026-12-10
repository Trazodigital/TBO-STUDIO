/**
 * Software-level test of REQ-0220 (docs/requirements/presentacion.md): Fuera de los paneles narrativos, la página no intercepta el scroll nativo.
 *
 * @sdoc[REQ-0220]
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
 * - Over a control that scrolls (the open list, a long message) the browser hands a wheel event or
 *   swipe the page does not prevent to that control; from outside, the case is that the page
 *   prevents none of them there.
 * - The inquiry is 1400 px high in a 1000 px window (test data).
 */
import { describe, expect, it } from 'vitest';
import { findAll, openSite, partOf, useProduct, type Site } from '../../support/product';

useProduct();

/** Wheel events and swipes: whether the page prevented any, and how far each moved the page. */
async function gestures(site: Site, deltas: readonly number[]) {
  const prevented: boolean[] = [];
  const moved: number[] = [];
  for (const delta of deltas) {
    const before = site.window.y();
    prevented.push(site.window.wheel(delta));
    moved.push(site.window.y() - before);
    await site.window.wait(200);
  }
  for (const distance of deltas) {
    const before = site.window.y();
    prevented.push(site.window.swipe(distance));
    moved.push(site.window.y() - before);
    await site.window.wait(200);
  }
  return { prevented: prevented.includes(true), moved };
}

describe('REQ-0220 — outside the narrative panels the page does not intercept native scrolling', () => {
  it('happy: with advantages in view, the wheel or a swipe scrolls the page as far as the gesture asks', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.ventajas.top + 50);
    await site.window.wait(200);
    expect(await gestures(site, [40, -40])).toEqual({ prevented: false, moved: [40, -40, 40, -40] });
  });

  it('edge: over an open option list or a message longer than its field, the wheel or a swipe scrolls the control', async () => {
    const site = openSite();
    await site.videoResult();
    site.window.drag(site.window.layout.captura.top + 100);
    await site.visitor.fillContact();
    await site.visitor.fillEmail();
    const [trigger] = findAll([partOf(site.render(), 'captura')], (node) => node.props.role === 'combobox');
    site.press(trigger!);
    const listOpen = findAll(site.render(), (node) => node.props.role === 'listbox').length;
    let prevented = [site.window.wheel(30), site.window.swipe(30)];
    for (let skipped = 0; skipped < 4; skipped += 1) await site.visitor.skip();
    await site.visitor.type('message', 'Una línea\n'.repeat(40));
    prevented = [...prevented, site.window.wheel(30), site.window.swipe(30)];
    expect([listOpen, site.controller.getState().step, prevented]).toEqual([
      1,
      'message',
      [false, false, false, false],
    ]);
  });

  it('error: with the inquiry taller than the window, no wheel event or swipe is dropped or jumps to another section', async () => {
    const site = openSite();
    await site.videoResult();
    const { captura } = site.window.layout;
    site.window.drag(captura.top);
    await site.window.wait(200);
    const before = site.window.moves.length;
    const result = await gestures(site, [100, 13, 7, 200, -50]);
    expect([captura.height > site.window.height(), result, site.window.moves.slice(before)]).toEqual([
      true,
      { prevented: false, moved: [100, 13, 7, 200, -50, 100, 13, 7, 200, -50] },
      [],
    ]);
  });
});
