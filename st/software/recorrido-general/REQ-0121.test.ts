/**
 * Software-level test of REQ-0121 (docs/requirements/recorrido-general.md): El recorrido integrado conserva las reglas de sus subflujos.
 *
 * @sdoc[REQ-0121]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "Se consulta esta vista macro" is read as behaviour only: the integrated journey, run, makes no
 *   attempt beyond those of its subflows. Whether the overview diagram draws extra attempts is a
 *   property of the documentation (docs/diagrams), not of the software, so no software test
 *   checks it.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, leadCalls, open, settle, settled, useProduct, webhookPosts, type World } from '../../support/product';

useProduct();

/** The whole journey: contact and email by hand, projectType by voice, the rest by hand, review, confirmation. */
async function journey(world: World) {
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  const session = await world.startVoice();
  session.toolCall('call-type', 'projectType', BRIEF.projectType);
  await settle();
  await world.visitor.answerQuestions();
  await world.visitor.type('message', BRIEF.message);
  await world.visitor.review();
  await world.visitor.submit();
  return { session, state: await settled(world) };
}

describe('REQ-0121 — the integrated journey keeps the rules of its subflows', () => {
  it('happy: a whole consultation applies the detailed rules without different validations', async () => {
    const world = open();
    await world.visitor.fillContact({ ...BRIEF, name: '  ' });
    const contactError = world.controller.getState().errors;
    await world.visitor.fillContact({ ...BRIEF, name: `  ${BRIEF.name} ` });
    await world.visitor.fillEmail({ ...BRIEF, email: 'ana@example' });
    const emailError = world.controller.getState().errors;
    await world.visitor.fillEmail({ ...BRIEF, email: ` ${BRIEF.email} ` });
    await world.visitor.answerQuestions();
    await world.visitor.type('message', ` ${BRIEF.message} `);
    await world.visitor.review();
    await world.visitor.submit();
    const state = await settled(world);
    expect([contactError, emailError, state.mode, JSON.parse(leadCalls(world)[0]?.body ?? '{}')]).toEqual([
      { name: 'required' },
      { email: 'invalid_email' },
      'accepted',
      BRIEF,
    ]);
  });

  it('error: the macro view does not duplicate the subflow attempts', async () => {
    const world = open();
    const { state } = await journey(world);
    const calls = world.network.calls.map((call) => `${call.method} ${call.path}`);
    expect([state.mode, calls, webhookPosts(world).length, world.live.connects.length]).toEqual([
      'accepted',
      ['POST /api/voice-token', 'POST /api/lead'],
      1,
      1,
    ]);
  });

  it('happy: a full inquiry adds no extra check, so "persona@gmail.com" and skipped optionals still pass', async () => {
    const world = open();
    const brief = {
      ...BRIEF,
      phone: '',
      company: '',
      email: 'persona@gmail.com',
      projectType: '',
      budget: '',
      timeline: '',
      industry: '',
      message: '',
    };
    await world.visitor.captureAll(brief);
    await world.visitor.review();
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, leadCalls(world)[0]?.status, JSON.parse(leadCalls(world)[0]?.body ?? '{}')]).toEqual([
      'accepted',
      202,
      brief,
    ]);
  });
});
