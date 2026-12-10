/**
 * Software-level test of REQ-0255 (docs/requirements/presentacion.md): Los textos de la página sólo afirman lo que el producto hace.
 *
 * @sdoc[REQ-0255]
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
 * - The states of the inquiry checked are its steps (contact, email, a question with its option list
 *   open, the message), voice active, a voice proposal to confirm, a voice failure, the review, a
 *   pending send, and an accepted, a rejected and a failed send; with the menu open and every FAQ
 *   answer opened. Every text the page shows is read, with its accessible names, placeholders and
 *   titles.
 * - A promise of a response time is a number of minutes, hours, days or weeks after "en", "dentro
 *   de", "antes de", "menos de" or "máximo", or words such as "al instante", "inmediatamente",
 *   "24/7" or "te contactaremos"; the project's own timeline options (in months) are not a response
 *   time. A metric is a percentage or words such as uptime, SLA or "operando al". A destination or
 *   integration the product lacks is a named CRM or automation service, or the word CRM; the
 *   commercial destination the product has is not named on the page.
 */
import { describe, expect, it } from 'vitest';
import {
  findAll,
  menuOf,
  navOf,
  never,
  openSite,
  pressNamed,
  recovered,
  settle,
  settled,
  textOf,
  useProduct,
  type Site,
} from '../../support/product';

useProduct();

/** Every text the page shows, with every accessible name, placeholder and title. */
function words(site: Site): string {
  const tree = site.render();
  const named = findAll(tree, () => true).flatMap((node) =>
    ['aria-label', 'placeholder', 'title', 'alt']
      .map((key) => node.props[key])
      .filter((value) => typeof value === 'string'),
  );
  return [...tree.map(textOf), ...named].join(' \n ');
}

/** The page in every state of the inquiry: each step, voice, a proposal, a voice failure, the review, pending, accepted, rejected and failed sends, and the menu open. */
async function everyState(): Promise<string[]> {
  const pages: string[] = [];
  const take = (site: Site) => pages.push(words(site));
  const site = openSite();
  take(site);
  pressNamed(site, navOf, 'MENU');
  take(site);
  pressNamed(site, menuOf, 'Cerrar');
  const questions = findAll(
    site.render(),
    (node) => node.type === 'button' && node.props['aria-expanded'] !== undefined,
  );
  for (const question of questions.slice(1)) site.press(question);
  take(site);
  await site.visitor.fillContact();
  take(site);
  await site.visitor.fillEmail();
  take(site);
  const [trigger] = findAll(site.render(), (node) => node.props.role === 'combobox');
  site.press(trigger!);
  take(site);
  const session = await site.startVoice();
  take(site);
  await site.visitor.type('company', 'Manual SA');
  session.toolCall('call-company', 'company', 'Propuesta SA');
  await settle();
  take(site);
  session.drop();
  await recovered(site);
  take(site);
  await site.visitor.captureAll();
  await site.visitor.review();
  take(site);
  await site.visitor.submit();
  await settled(site);
  take(site);
  const failing = openSite();
  failing.outside.webhook.script = 'server-error';
  await failing.visitor.captureAll();
  await failing.visitor.review();
  await failing.visitor.submit();
  await settled(failing);
  take(failing);
  const rejected = openSite({
    serve: async (path, request, forward) => {
      if (path !== '/api/lead') return forward(path, request);
      const body = { ...((await request.json()) as Record<string, string>), email: 'ana@example' };
      return forward(
        path,
        new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }),
      );
    },
  });
  await rejected.visitor.captureAll();
  await rejected.visitor.review();
  await rejected.visitor.submit();
  await settled(rejected);
  take(rejected);
  const pending = openSite({
    serve: (path, request, forward) => (path === '/api/lead' ? never<Response>() : forward(path, request)),
  });
  await pending.visitor.captureAll();
  await pending.visitor.review();
  await pending.visitor.submit();
  take(pending);
  return pages;
}

/** A promised response time: within a number of minutes, hours or days, or at once. */
const RESPONSE_TIME =
  /\b(en|dentro de|antes de|menos de|máximo|en un plazo de)\s+(\d+|un|una|dos|tres|veinticuatro)\s*(minutos?|min|horas?|hrs?|h|días?|semanas?)\b|24\/7|\bal instante\b|\binmediatamente\b|\bplazo de respuesta\b|\bte (contactaremos|responderemos|llamaremos)\b/i;
const METRIC = /\d+(?:[.,]\d+)?\s*%|\buptime\b|\bSLA\b|\boperando al\b|99[.,]9/i;
const DESTINATIONS =
  /\b(Airtable|HubSpot|Notion|Salesforce|Zapier|Make\.com|Mailchimp|Pipedrive|Zoho|Monday\.com|Trello|Slack|CRM)\b/i;

describe("REQ-0255 — the page's texts claim only what the product does", () => {
  it('happy: on the open page, in every state of the inquiry, no text promises a response time', async () => {
    const pages = await everyState();
    expect([pages.length, pages.flatMap((page) => page.match(RESPONSE_TIME) ?? [])]).toEqual([14, []]);
  });

  it('error: on the open page, in every state of the inquiry, no metric nobody measures appears, such as Sistemas operando al 99.98%', async () => {
    const pages = await everyState();
    expect(pages.flatMap((page) => page.match(METRIC) ?? [])).toEqual([]);
  });

  it('error: on the open page, in every state of the inquiry, no destination or integration the product lacks appears, such as Airtable, HubSpot or Notion', async () => {
    const pages = await everyState();
    expect(pages.flatMap((page) => page.match(DESTINATIONS) ?? [])).toEqual([]);
  });
});
