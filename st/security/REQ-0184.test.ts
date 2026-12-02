/**
 * Security measurement of REQ-0184 (docs/requirements/voz-campos.md): Los eventos del flujo de actualización por voz excluyen datos personales, campos, audio y credenciales.
 *
 * @sdoc[REQ-0184]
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
 * - A proposal the voice makes with a badly formed email (`canario.qx7zr@example`) or for an
 *   unknown field (`apellido` = `Canario Apellido Qx7Zr`) is counted as protected too.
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
  settle,
  useProduct,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0184', leaks);
  return found;
}

const TYPED = 'canario.qx7zr@example';
const UNKNOWN = 'Canario Apellido Qx7Zr';

describe('REQ-0184 — voz_campos events exclude personal data, fields, audio and credentials', () => {
  it('happy: with decoy data in fields and credentials, every relevant case is recorded without it', async () => {
    const world = open();
    const session = await world.startVoice();
    world.audio.speak();
    session.speak(ASSISTANT_AUDIO);
    session.toolCall('call-name', 'name', CANARY_BRIEF.name);
    await world.visitor.type('company', 'Manual Qx7Zr SA');
    session.toolCall('call-company', 'company', CANARY_BRIEF.company);
    await settle();
    await world.visitor.decide('keep');
    session.toolCall('call-phone', 'phone', CANARY_BRIEF.phone);
    await world.visitor.type('phone', '55 0000 0000');
    await settle();
    await world.visitor.pressMic();
    const items = faroItems(world, 'voz_campos');
    expect([items.length > 0, measure(items, [...protectedValues(world), 'Manual Qx7Zr SA'])]).toEqual([true, 0]);
  });

  it('error: a provider or validation failure is recorded without it', async () => {
    const world = open();
    await world.visitor.fillContact(CANARY_BRIEF);
    const session = await world.startVoice();
    session.toolCall('call-email', 'email', TYPED);
    session.toolCall('call-unknown', 'apellido', UNKNOWN);
    await settle();
    const items = faroItems(world, 'voz_campos');
    expect([
      items.filter((item) => item.event.event.endsWith('.error')).length,
      measure(items, [...protectedValues(world), TYPED, UNKNOWN]),
    ]).toEqual([2, 0]);
  });
});
