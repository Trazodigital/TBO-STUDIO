/**
 * Software-level test of REQ-0046 (docs/requirements/preguntas-proyecto.md): La _captura_ presenta una sola pregunta de proyecto activa.
 *
 * @sdoc[REQ-0046]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { atQuestions, BRIEF, position, useProduct } from '../../support/product';

useProduct();

describe('REQ-0046 — capture presents one active project question', () => {
  it('happy: once the email is confirmed, projectType is presented with the earlier answer above it', async () => {
    const world = await atQuestions();
    const page = world.page();
    const answer = page.indexOf(`>${BRIEF.email}</span>`);
    expect([position(world), answer >= 0, page.indexOf('data-field="projectType"') > answer]).toEqual([0, true, true]);
  });

  it('edge: the pending questions are not presented as simultaneous free inputs', async () => {
    const page = (await atQuestions()).page();
    const selectors = page.match(/role="combobox"/g) ?? [];
    const others = ['data-field="budget"', 'data-field="timeline"', 'data-field="industry"', 'name="message"'];
    expect([selectors.length, others.filter((part) => page.includes(part)), page.includes('<input')]).toEqual([
      1,
      [],
      false,
    ]);
  });
});
