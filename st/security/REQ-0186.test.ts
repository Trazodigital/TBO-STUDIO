/**
 * Security measurement of REQ-0186 (docs/requirements/voz-cierre.md): Los eventos del flujo de cierre de voz excluyen datos personales, campos, audio y credenciales.
 *
 * @sdoc[REQ-0186]
 *
 * Measures the metric from outside (st/support/product.ts): the flow's acceptance cases run with
 * decoy data (st/support/product.ts, CANARY_BRIEF and CANARY_SETTINGS) and every telemetry item the
 * receivers got is searched for it.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The metric counts one leak per (telemetry item, protected value) pair where the item
 *   carries the value (st/support/product.ts, countLeaks): the decoy brief and its catalog
 *   codes, the decoy credentials, the issued ephemeral credentials and the audio of both
 *   directions, also URL-encoded; a value of 8 characters or more is found inside any string,
 *   a shorter one (a catalog code) only as a whole string. A Faro item is its event with the
 *   metadata it carried; a log item is a line Loki received or the function wrote to standard
 *   output.
 * - The measurement is the running total over the file's cases, written to
 *   reports/security/measurements/<REQ>.json after each case; it is compared with the
 *   threshold `== 0 filtraciones` by the gate.
 * - The voice close results are: turned off by the visitor, closed by the review, a dropped
 *   channel and a GoAway.
 */
import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_AUDIO,
  CANARY_BRIEF,
  CANARY_SETTINGS,
  countLeaks,
  faroItems,
  open,
  protectedValues,
  recordLeaks,
  recovered,
  settle,
  useProduct,
  type World,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0186', leaks);
  return found;
}

/** A voice session with the decoy contact captured and audio both ways, before it closes. */
async function talking(world: World) {
  await world.visitor.fillContact(CANARY_BRIEF);
  const session = await world.startVoice();
  session.toolCall('call-email', 'email', CANARY_BRIEF.email);
  world.audio.speak();
  session.speak(ASSISTANT_AUDIO);
  await settle();
  return session;
}

describe('REQ-0186 — voz_cierre events exclude personal data, fields, audio and credentials', () => {
  it('happy: with decoy data in fields and credentials, every relevant case is recorded without it', async () => {
    const off = open();
    await talking(off);
    await off.visitor.pressMic();
    const review = open();
    await talking(review);
    await review.visitor.continue();
    await review.visitor.answerQuestions(CANARY_BRIEF);
    await review.visitor.type('message', CANARY_BRIEF.message);
    await review.visitor.review();
    const found = [off, review].map((world) => measure(faroItems(world, 'voz_cierre'), protectedValues(world)));
    expect([[off, review].map((world) => faroItems(world, 'voz_cierre').length > 0), found]).toEqual([
      [true, true],
      [0, 0],
    ]);
  });

  it('error: a provider or validation failure is recorded without it', async () => {
    const dropped = open();
    (await talking(dropped)).drop();
    await recovered(dropped);
    const away = open();
    (await talking(away)).goAway();
    await recovered(away);
    const found = [dropped, away].map((world) => measure(faroItems(world, 'voz_cierre'), protectedValues(world)));
    expect([[dropped, away].map((world) => faroItems(world, 'voz_cierre').at(-1)?.event.outcome), found]).toEqual([
      ['channel_error', 'go_away'],
      [0, 0],
    ]);
  });
});
