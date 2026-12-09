/**
 * Software-level test of REQ-0229 (docs/requirements/presentacion.md): Con _movimiento reducido_ el orbe queda quieto y el _panel de voz_ sigue indicando el estado.
 *
 * @sdoc[REQ-0229]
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
 * - The orb is drawn on a canvas; that it does not move is read where the panel carries it: the
 *   orb's wrapper says it is paused (data-orb-paused), the value the panel gives ThinkingOrb's
 *   paused. A change of scale under the pointer is the panel's hover:scale class.
 */
import { describe, expect, it } from 'vitest';
import { classesOf, findAll, openSite, textOf, useProduct, type Site } from '../../support/product';

useProduct();

/** The voice panel as the page shows it: the orb's state and motion, the state line and its hover scale. */
function voicePanel(site: Site) {
  const [card] = findAll(site.render(), (node) => node.props['data-card'] === 'voice');
  const [panel] = findAll([card!], (node) => node.type === 'section');
  const [orb] = findAll([panel!], (node) => node.props['data-orb'] !== undefined);
  return {
    orb: orb?.props['data-orb'],
    still: orb?.props['data-orb-paused'],
    state: textOf(findAll([panel!], (node) => node.type === 'p')[0]!),
    scales: classesOf(panel!).some((name) => name.startsWith('hover:scale')),
  };
}

describe('REQ-0229 — with reduced motion the orb is still and the voice panel still says the state', () => {
  it('happy: with reduced motion and voice at rest, the orb does not move and the panel reads MODO REPOSO ACTIVO', () => {
    const site = openSite({ reducedMotion: true });
    expect(voicePanel(site)).toEqual({ orb: 'solving', still: true, state: 'MODO REPOSO ACTIVO', scales: false });
  });

  it('edge: with reduced motion and the voice session ready, the orb does not move and the panel reads ESCUCHANDO VOZ ACTIVA', async () => {
    const site = openSite({ reducedMotion: true });
    await site.startVoice();
    expect(voicePanel(site)).toEqual({ orb: 'listening', still: true, state: 'ESCUCHANDO VOZ ACTIVA', scales: false });
  });

  it('edge: with reduced motion, the pointer over the orb does not change its scale', () => {
    const still = voicePanel(openSite({ reducedMotion: true }));
    const moving = voicePanel(openSite({ reducedMotion: false }));
    expect([still.scales, moving.scales]).toEqual([false, true]);
  });
});
