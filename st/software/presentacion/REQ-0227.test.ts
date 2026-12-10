/**
 * Software-level test of REQ-0227 (docs/requirements/presentacion.md): La _interacción con la consulta_ suspende el _centrado automático_.
 *
 * @sdoc[REQ-0227]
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
 * - The inquiry is 900 px high in a 1000 px window (st/support/product.ts, FITTING), so that the
 *   centring would move the page when nothing suspends it; the first case shows it does, once,
 *   before the visitor focuses a field.
 * - The scroll events within a second of a scroll the page itself made are the page's own (page-
 *   scroller, ADR-0019), so the visitor scrolls again only once that second is over.
 * - An open selector keeps the focus on its combobox (D22); a pending send is a lead-submitter that
 *   never answers the browser; a section changing its height makes the browser fire a scroll event
 *   (scroll anchoring), the worst case for the rule.
 */
import { describe, expect, it } from 'vitest';
import { FITTING, findAll, never, openSite, partOf, settle, useProduct, type Site } from '../../support/product';

useProduct();

/** The page left with the inquiry filling most of the window, off its centre; the visitor scrolls a little and stops. */
async function scrollAndStop(site: Site) {
  const before = site.window.moves.length;
  site.window.wheel(100);
  await site.window.wait(16);
  site.window.wheel(-50);
  await site.window.wait(300);
  return site.window.moves.slice(before);
}

async function nearInquiry(options: Parameters<typeof openSite>[0] = {}) {
  const site = openSite({ layout: FITTING, ...options });
  await site.videoResult();
  site.window.drag(site.window.layout.captura.top - 200);
  await site.window.wait(300); // the page centres the inquiry: nothing suspends it yet
  const centred = site.window.y();
  await site.window.wait(1000); // the scroll events of the page's own move are over (ADR-0019)
  site.window.drag(centred - 150);
  site.window.focusInquiry(false);
  return { site, centred };
}

describe('REQ-0227 — interacting with the inquiry suspends the automatic centring', () => {
  it('happy: with the focus on a field of the inquiry, which fits in the window, the page stays where the visitor left it', async () => {
    const { site } = await nearInquiry();
    const withoutFocus = await scrollAndStop(site);
    await site.window.wait(1000);
    site.window.drag(site.window.y() - 150);
    site.window.focusInquiry(true); // the visitor focuses the name field
    const left = site.window.y();
    const withFocus = await scrollAndStop(site);
    expect([withoutFocus.length, withFocus, site.window.y()]).toEqual([1, [], left + 50]);
  });

  it('edge: with an option selector open, voice active or a proposal to confirm, the page stays where the visitor left it', async () => {
    const select = await nearInquiry();
    await select.site.visitor.fillContact();
    await select.site.visitor.fillEmail();
    const [trigger] = findAll([partOf(select.site.render(), 'captura')], (node) => node.props.role === 'combobox');
    select.site.press(trigger!); // the list opens: the focus is on its combobox (D22)
    const open = findAll(select.site.render(), (node) => node.props.role === 'listbox').length;
    const withList = await scrollAndStop(select.site);

    const voice = await nearInquiry();
    const session = await voice.site.startVoice();
    voice.site.window.focusInquiry(false);
    const withVoice = await scrollAndStop(voice.site);
    await voice.site.visitor.type('company', 'Manual SA');
    session.toolCall('call-company', 'company', 'Propuesta SA');
    await settle();
    voice.site.window.focusInquiry(false);
    const withProposal = await scrollAndStop(voice.site);
    expect([open, withList, withVoice, voice.site.controller.getState().pendingConflict?.field, withProposal]).toEqual([
      1,
      [],
      [],
      'company',
      [],
    ]);
  });

  it("edge: right after a press on the brief during the review, or with a send pending, a change of the section's height does not move the page", async () => {
    const review = await nearInquiry();
    await review.site.visitor.captureAll();
    await review.site.visitor.review();
    review.site.window.drag(review.centred);
    await review.site.window.wait(300);
    const [row] = findAll([partOf(review.site.render(), 'captura')], (node) => node.type === 'dd');
    review.site.press(row!); // a press on the brief's text, which takes no focus
    const before = review.site.window.moves.length;
    review.site.window.resize('captura', 950); // the browser reports the change with a scroll event
    await review.site.window.wait(300);
    const afterPress = review.site.window.moves.slice(before);

    const pending = await nearInquiry({
      serve: (path, request, forward) => (path === '/api/lead' ? never<Response>() : forward(path, request)),
    });
    await pending.site.visitor.captureAll();
    await pending.site.visitor.review();
    await pending.site.visitor.submit();
    pending.site.window.drag(pending.centred);
    await pending.site.window.wait(300);
    const start = pending.site.window.moves.length;
    pending.site.window.resize('captura', 950);
    await pending.site.window.wait(300);
    expect([afterPress, pending.site.controller.getState().mode, pending.site.window.moves.slice(start)]).toEqual([
      [],
      'submitting',
      [],
    ]);
  });
});
