/**
 * Security measurement of REQ-0182 (docs/requirements/voz-inicio.md): Los eventos de inicio de voz enviados a Faro excluyen contenido personal y secretos.
 *
 * @sdoc[REQ-0182]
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
 * - The voice start results are: ready, microphone denied, the provider busy (HTTP 429) and
 *   the WSS refused.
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
  useProduct,
  type World,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0182', leaks);
  return found;
}

/** One voice start per result, each after the decoy contact was typed; the worlds, in order. */
async function starts() {
  const worlds = [];
  const ready = open();
  await ready.visitor.fillContact(CANARY_BRIEF);
  const session = await ready.startVoice();
  ready.audio.speak();
  session.speak(ASSISTANT_AUDIO);
  worlds.push(ready);
  for (const fail of [
    (world: World) => void (world.audio.permission = 'deny'),
    (world: World) => void (world.outside.gemini.script = 'busy'),
    (world: World) => void (world.live.script = 'refuse'),
  ]) {
    const world = open();
    await world.visitor.fillContact(CANARY_BRIEF);
    fail(world);
    await world.visitor.pressMic();
    await recovered(world);
    worlds.push(world);
  }
  for (const world of worlds) await world.outside.flushBackground();
  return worlds;
}

const items = (world: World) => faroItems(world, 'voz_inicio');

describe('REQ-0182 — voice start events sent to Faro exclude personal content and secrets', () => {
  it('happy: with decoy data in fields and credentials, every relevant case is recorded without it', async () => {
    const worlds = await starts();
    const found = worlds.map((world) => measure(items(world), protectedValues(world)));
    expect([worlds.map((world) => items(world).length > 0), found]).toEqual([
      [true, true, true, true],
      [0, 0, 0, 0],
    ]);
  });

  it('error: a provider or validation failure is recorded without it', async () => {
    const world = open();
    await world.visitor.fillContact(CANARY_BRIEF);
    world.outside.gemini.script = 'busy';
    await world.visitor.pressMic();
    await recovered(world);
    await world.outside.flushBackground();
    const recorded = items(world);
    expect([recorded.length > 0, measure(recorded, protectedValues(world))]).toEqual([true, 0]);
  });
});
