/**
 * End-to-end test of REQ-0007 (docs/requirements/sistema.md): El producto encamina solicitudes al _destino comercial_ configurado.
 *
 * @sdoc[REQ-0007]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - What the visitor is told is read on the page; a claim of a final storage or a completed
 *   follow-up would use words such as "completado", "guardado", "almacenado" or "registrado".
 *   The wording itself stays open (frontend design D17).
 * - Corrected by the bridge tester (change request #44, stage 8): the check searched /complet/,
 *   broader than the words above, and so matched the inquiry section's approved subtitle "...deja
 *   que el asistente de voz complete los campos conversando contigo." (checkpoint 2), which claims no
 *   receipt. It now searches exactly the participles this assumption names: /completad/ for
 *   "completado" or "completada"; every other check is unchanged.
 * - "Changing the configured receiver" is a cold start of the functions with another
 *   LEAD_WEBHOOK_URL (test data, an Apps Script address of the same shape); the receiver there is
 *   the fake webhook answering 204 (st/support/product.ts, webhookAnswers).
 */
import { describe, expect, it } from 'vitest';
import {
  atReview,
  BRIEF,
  openWorld,
  settled,
  startBackends,
  useProduct,
  WEBHOOK_URL,
  webhookAnswers,
  webhookPosts,
} from '../support/product';

const OTHER_RECEIVER = 'https://script.google.com/macros/s/st-other-deployment-not-real/exec';

useProduct();

describe('REQ-0007 — the product routes requests to the configured commercial destination', () => {
  it('happy: a valid request accepted by the integration goes to the configured receiver', async () => {
    const world = await atReview();
    await world.visitor.submit();
    await settled(world);
    const [delivery] = webhookPosts(world);
    expect([delivery?.url.startsWith(WEBHOOK_URL), JSON.parse(delivery?.body ?? '{}').email]).toEqual([
      true,
      BRIEF.email,
    ]);
  });

  it('error: when the integration refuses, no commercial receipt is claimed', async () => {
    const world = await atReview();
    world.outside.webhook.script = 'server-error';
    await world.visitor.submit();
    const state = await settled(world);
    expect([
      state.mode,
      world.page().includes('data-outcome="accepted"'),
      /completad|guardad|almacenad|registrad/i.test(world.page()),
    ]).toEqual(['review', false, false]);
  });

  it('happy: changing the configured receiver sends the next accepted request to the new receiver', async () => {
    const world = await atReview(openWorld(await startBackends({ LEAD_WEBHOOK_URL: OTHER_RECEIVER })));
    webhookAnswers(world, () => new Response(null, { status: 204 }), OTHER_RECEIVER);
    await world.visitor.submit();
    const state = await settled(world);
    expect([state.mode, webhookPosts(world).map((call) => call.url), world.outside.unexpected]).toEqual([
      'accepted',
      [OTHER_RECEIVER],
      [],
    ]);
  });
});
