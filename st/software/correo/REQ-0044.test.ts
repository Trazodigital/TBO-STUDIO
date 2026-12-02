/**
 * Software-level test of REQ-0044 (docs/requirements/correo.md): La fila de correo trunca sólo su representación visual.
 *
 * @sdoc[REQ-0044]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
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
});
