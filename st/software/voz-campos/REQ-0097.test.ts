/**
 * Software-level test of REQ-0097 (docs/requirements/voz-campos.md): Una propuesta válida sin _conflicto manual_ actualiza el campo.
 *
 * @sdoc[REQ-0097]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's calls are scripted with their wire shape (`toolCall.functionCalls[{id, name,
 *   args}]`); what Gemini decides to call is not under test.
 * - "Reflected before ok" is seen at the moment the answer leaves on the channel: the journey
 *   state and the page already hold the value.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, results, settle, useProduct, type World, type ScriptedSession } from '../../support/product';

useProduct();

/** What the journey holds and the page shows of one field when the first answer leaves on the channel. */
function atAnswer(world: World, session: ScriptedSession, field: 'company' | 'name') {
  const seen: unknown[] = [];
  const send = session.sendToolResponse.bind(session);
  (session as { sendToolResponse: typeof send }).sendToolResponse = (reply) => {
    seen.push([world.controller.getState().values[field], world.page()]);
    send(reply);
  };
  return seen;
}

describe('REQ-0097 — a valid proposal with no manual conflict updates the field', () => {
  it('happy: a valid field with no earlier edit is normalized, stored and shown before the ok', async () => {
    const world = open();
    const session = await world.startVoice();
    const seen = atAnswer(world, session, 'company');
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    const [[stored, page]] = seen as [[string, string]];
    expect([stored, page.includes(`value="${BRIEF.company}"`), results(session)]).toEqual([
      BRIEF.company,
      true,
      [['call-company', 'ok']],
    ]);
  });

  it('error: a text value with outer spaces is trimmed before the answer', async () => {
    const world = open();
    const session = await world.startVoice();
    const seen = atAnswer(world, session, 'name');
    session.toolCall('call-name', 'name', `   ${BRIEF.name}   `);
    await settle();
    expect([seen[0] && (seen[0] as [string])[0], results(session)]).toEqual([BRIEF.name, [['call-name', 'ok']]]);
  });
});
