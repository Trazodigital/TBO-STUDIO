/**
 * Security measurement of REQ-0178 (docs/requirements/envio.md): Los eventos de entrega enviados a Loki excluyen contenido personal y secretos.
 *
 * @sdoc[REQ-0178]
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
 * - A rejected delivery is produced by rewriting the brief's email in transit to `ana@example`
 *   (st/support/product.ts, openTampered); that typed value is counted as protected too.
 * - A timed-out delivery is the browser's network holding the server's answer
 *   (st/support/product.ts, openSilentLead); the client's own bound runs in real time.
 */
import { describe, expect, it } from 'vitest';
import {
  atReview,
  CANARY_BRIEF,
  CANARY_SETTINGS,
  countLeaks,
  logItems,
  open,
  openSilentLead,
  openTampered,
  protectedValues,
  recordLeaks,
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
  recordLeaks('REQ-0178', leaks);
  return found;
}

/** One delivery of the decoy brief per result the browser can get; the worlds, in order. */
async function deliveries() {
  const worlds = [];
  const accepted = await atReview(open(), CANARY_BRIEF);
  await accepted.visitor.submit();
  await settled(accepted);
  worlds.push(accepted);
  const failed = await atReview(open(), CANARY_BRIEF);
  failed.outside.webhook.script = 'server-error';
  await failed.visitor.submit();
  await settled(failed);
  worlds.push(failed);
  const network = await atReview(open(), CANARY_BRIEF);
  network.network.offline = true;
  await network.visitor.submit();
  await settled(network);
  worlds.push(network);
  const timeout = await atReview(openSilentLead({ processing: true }), CANARY_BRIEF);
  await timeout.visitor.submit();
  await settled(timeout, 12000);
  worlds.push(timeout);
  for (const world of worlds) await world.outside.flushBackground();
  return worlds;
}

/** The rejected delivery: the brief's email made invalid in transit. */
async function rejected() {
  const world = await atReview(openTampered(), CANARY_BRIEF);
  await world.visitor.submit();
  await settled(world);
  await world.outside.flushBackground();
  return world;
}

const items = (world: World) => logItems(world, 'envio');

describe('REQ-0178 — delivery events sent to Loki exclude personal content and secrets', () => {
  it(
    'happy: with decoy data, an accepted delivery, a webhook 5xx, an offline network and a timeout are recorded without it',
    { timeout: 40000 },
    async () => {
      const worlds = await deliveries();
      const found = worlds.map((world) => measure(items(world), protectedValues(world)));
      expect([worlds.map((world) => items(world).length > 0), found]).toEqual([
        [true, true, false, true],
        [0, 0, 0, 0],
      ]);
    },
  );

  it('error: the rejection event carries neither the email nor the message', async () => {
    const world = await rejected();
    const recorded = items(world);
    expect([recorded.length > 0, measure(recorded, [...protectedValues(world), 'ana@example'])]).toEqual([true, 0]);
  });
});
