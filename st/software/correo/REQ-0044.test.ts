/**
 * Software-level test of REQ-0044 (docs/requirements/correo.md): La fila de correo trunca sólo su representación visual.
 *
 * @sdoc[REQ-0044]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Whether an email fits in 55 % of the row, and so whether the ellipsis is drawn, is a layout
 *   the browser computes from the row's width and the font; with no browser runner in the stack it
 *   cannot be measured. The closest observation from outside is the markup: every email, short or
 *   long, is written whole into a value box limited to 55 % of the row that hides its overflow
 *   without wrapping and marks it with an ellipsis (max-width:55%, overflow:hidden,
 *   white-space:nowrap, text-overflow:ellipsis), and the product never cuts the text or writes an
 *   ellipsis of its own. A browser then draws the ellipsis only when the text overflows that box.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, atReview, BRIEF, leadCalls, open, settled, useProduct } from '../../support/product';

useProduct();

const LONG_EMAIL = `ana.lopez.directora.comercial.regional@${'subdominio-corporativo.'.repeat(4)}example.com`;

describe('REQ-0044 — the email row cuts only its visual representation', () => {
  it('happy: a long confirmed email is drawn in a compact row with an ellipsis, its value at 55 % of the width', async () => {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email: LONG_EMAIL });
    const page = world.page();
    const end = page.indexOf(`>${LONG_EMAIL}</span>`);
    const style = page.slice(page.lastIndexOf('<span', end), end);
    expect([end >= 0, style.includes('max-width:55%'), style.includes('text-overflow:ellipsis')]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('edge: the brief built from it holds the whole email', async () => {
    const world = await atReview(open(), { ...BRIEF, email: LONG_EMAIL });
    await world.visitor.submit();
    await settled(world);
    const sent = JSON.parse(leadCalls(world)[0]?.body ?? '{}') as Record<string, string>;
    expect([world.controller.getState().values.email, sent.email]).toEqual([LONG_EMAIL, LONG_EMAIL]);
  });

  /** The compact row's value box of `email` on the first question: its style and its text. */
  async function emailRow(email: string) {
    const world = await atEmail();
    await world.visitor.fillEmail({ ...BRIEF, email });
    const row = world.page().match(/<span>Correo[^<]*<\/span><span style="([^"]*)">([^<]*)<\/span>/);
    return { style: row?.[1], text: row?.[2] };
  }

  const ROW_RULE = 'max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

  it('edge: an email that fits within 55 % of the row is written whole, with no ellipsis of the product', async () => {
    expect(await emailRow('a@b.co')).toEqual({ style: ROW_RULE, text: 'a@b.co' });
  });

  it('edge: an email just wider than 55 % of the row is left to the row rule that draws the ellipsis, its text whole', async () => {
    const email = `ana.lopez.directora@${'comercial-'.repeat(2)}example.com`;
    expect(await emailRow(email)).toEqual({ style: ROW_RULE, text: email });
  });
});
