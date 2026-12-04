/**
 * Security measurement of REQ-0167 (docs/requirements/contacto.md): Los eventos del flujo de contacto excluyen datos personales, campos, audio y credenciales.
 *
 * @sdoc[REQ-0167]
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
  useProduct,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0167', leaks);
  return found;
}

describe('REQ-0167 — contacto events exclude personal data, fields, audio and credentials', () => {
  it('happy: with decoy data, the events of every result carry none of it', async () => {
    const world = open();
    await world.visitor.continue();
    await world.visitor.fillContact(CANARY_BRIEF);
    const items = faroItems(world, 'contacto');
    expect([items.map((item) => item.event.event), measure(items, protectedValues(world))]).toEqual([
      ['tbo.contacto.start', 'tbo.contacto.error', 'tbo.contacto.start', 'tbo.contacto.end'],
      0,
    ]);
  });

  it('error: an error with captured data does not leak it', async () => {
    const world = open();
    const session = await world.startVoice();
    session.toolCall('call-phone', 'phone', CANARY_BRIEF.phone);
    world.audio.speak();
    session.speak(ASSISTANT_AUDIO);
    await world.visitor.type('company', CANARY_BRIEF.company);
    await world.visitor.type('name', '   ');
    await world.visitor.continue();
    const items = faroItems(world, 'contacto');
    expect([items.at(-1)?.event.outcome, measure(items, protectedValues(world))]).toEqual(['required', 0]);
  });
});
