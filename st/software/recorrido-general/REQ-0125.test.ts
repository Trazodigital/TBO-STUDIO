/**
 * Software-level test of REQ-0125 (docs/requirements/recorrido-general.md): La voz no confirma automáticamente la entrega comercial.
 *
 * @sdoc[REQ-0125]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - "The assistant proposes sending" is Gemini calling a function other than llenar_campo
 *   (here `enviar_solicitud`) on the channel: the only tool the credential locks in is
 *   llenar_campo.
 */
import { describe, expect, it } from 'vitest';
import { atMessage, BRIEF, leadCalls, open, settle, useProduct, webhookPosts } from '../../support/product';

useProduct();

describe('REQ-0125 — voice does not confirm the commercial delivery by itself', () => {
  it('happy: with assisted capture active, dictated data is taken in and the visitor keeps the decision to send', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-name', 'name', BRIEF.name);
    session.toolCall('call-company', 'company', BRIEF.company);
    await settle();
    const { mode, values } = world.controller.getState();
    expect([mode, values.name, values.company, leadCalls(world)]).toEqual([
      'voice-active',
      BRIEF.name,
      BRIEF.company,
      [],
    ]);
  });

  it('error: when the assistant proposes sending, it does not replace the human confirmation', async () => {
    const world = await atMessage();
    const session = await world.startVoice();
    session.receive({ toolCall: { functionCalls: [{ id: 'call-send', name: 'enviar_solicitud', args: {} }] } });
    await settle();
    expect([world.controller.getState().mode, leadCalls(world), webhookPosts(world)]).toEqual(['voice-active', [], []]);
    expect(JSON.stringify(world.outside.gemini.calls[0]?.body)).not.toContain('enviar');
  });
});
