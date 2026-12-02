/**
 * Security measurement of REQ-0189 (docs/requirements/recorrido-general.md): Los eventos del flujo de recorrido general excluyen datos personales, campos, audio y credenciales.
 *
 * @sdoc[REQ-0189]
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
  settle,
  settled,
  useProduct,
  type World,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0189', leaks);
  return found;
}

/** The whole journey with the decoy brief: contact by voice, the rest by hand, then the send. */
async function journey(world: World) {
  const session = await world.startVoice();
  session.toolCall('call-name', 'name', CANARY_BRIEF.name);
  world.audio.speak();
  session.speak(ASSISTANT_AUDIO);
  await settle();
  await world.visitor.pressMic();
  await world.visitor.captureAll(CANARY_BRIEF);
  await world.visitor.review();
  await world.visitor.submit();
  await settled(world);
}

describe('REQ-0189 — recorrido_general events exclude personal data, fields, audio and credentials', () => {
  it('happy: with decoy data, the events of every result carry none of it', async () => {
    const world = open();
    await journey(world);
    const items = faroItems(world, 'recorrido_general');
    expect([items.map((item) => item.event.event), measure(items, protectedValues(world))]).toEqual([
      ['tbo.recorrido_general.start', 'tbo.recorrido_general.end'],
      0,
    ]);
  });

  it('error: an error with captured data does not leak it', async () => {
    const world = open();
    world.outside.webhook.script = 'server-error';
    await journey(world);
    const items = faroItems(world, 'recorrido_general');
    expect([items.at(-1)?.event.outcome, measure(items, protectedValues(world))]).toEqual(['failed', 0]);
  });
});
