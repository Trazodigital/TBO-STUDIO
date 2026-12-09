/**
 * Security measurement of REQ-0266 (docs/requirements/presentacion.md): Los eventos del flujo de _presentación de TBO_ excluyen datos personales, campos, audio y credenciales.
 *
 * @sdoc[REQ-0266]
 *
 * Measures the metric from outside (st/support/product.ts, openSite): the flow's acceptance cases run
 * with decoy data (CANARY_BRIEF and CANARY_SETTINGS) over the sample of the requirement — one page
 * load per outcome: video playing, video not loading, autoplay blocked, reduced motion — and every
 * telemetry item of the flow the receivers got is searched for it.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - tbo.presentacion.start is emitted when the page is created, before anything can be typed, so the
 *   video's result is held until the decoy brief is typed, a voice session has issued its credential
 *   and audio has crossed the channel both ways: the end or error is then emitted with all of it in the
 *   page. With reduced motion at load the end comes at once (D24), before anything is typed; that load
 *   is still a sample.
 * - The metric counts one leak per (telemetry item, protected value) pair where the item carries the
 *   value (st/support/product.ts, countLeaks): the decoy brief and its catalog codes, the decoy
 *   credentials, the issued ephemeral credential and the audio of both directions, also URL-encoded.
 *   A Faro item is its event with the metadata it carried.
 * - The measurement is the running total over the file's cases, written to
 *   reports/security/measurements/REQ-0266.json after each case; it is compared with the threshold
 *   `== 0 filtraciones` by the gate.
 */
import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_AUDIO,
  CANARY_BRIEF,
  CANARY_SETTINGS,
  countLeaks,
  faroItems,
  openSite,
  protectedValues,
  recordLeaks,
  settle,
  useProduct,
  type VideoScript,
} from '../support/product';

useProduct(CANARY_SETTINGS);

let leaks = 0;

/** Counts one case's leaks, adds them to the requirement's running total and records it. */
function measure(items: readonly unknown[], values: readonly string[]): number {
  const found = countLeaks(items, values);
  leaks += found;
  recordLeaks('REQ-0266', leaks);
  return found;
}

/** One page load of the sample: the decoy brief typed, voice used, then the video's result. */
async function load(video: VideoScript, reducedMotion = false) {
  const site = openSite({ video, reducedMotion });
  await site.visitor.captureAll(CANARY_BRIEF);
  const session = await site.startVoice();
  site.audio.speak();
  session.speak(ASSISTANT_AUDIO);
  await settle();
  await site.videoResult();
  const items = faroItems(site, 'presentacion');
  return {
    events: items.map((item) => [item.event.event, item.event.outcome]),
    leaks: measure(items, protectedValues(site)),
  };
}

describe('REQ-0266 — presentacion events exclude personal data, fields, audio and credentials', () => {
  it('happy: with decoy data in the capture, tbo.presentacion.start and tbo.presentacion.end carry none of it', async () => {
    expect([await load('plays'), await load('plays', true)]).toEqual([
      {
        events: [
          ['tbo.presentacion.start', undefined],
          ['tbo.presentacion.end', undefined],
        ],
        leaks: 0,
      },
      {
        events: [
          ['tbo.presentacion.start', undefined],
          ['tbo.presentacion.end', undefined],
        ],
        leaks: 0,
      },
    ]);
  });

  it('error: with decoy data in the capture, tbo.presentacion.error carries none of it either', async () => {
    expect([await load('unavailable'), await load('blocked')]).toEqual([
      {
        events: [
          ['tbo.presentacion.start', undefined],
          ['tbo.presentacion.error', 'video_unavailable'],
        ],
        leaks: 0,
      },
      {
        events: [
          ['tbo.presentacion.start', undefined],
          ['tbo.presentacion.error', 'autoplay_blocked'],
        ],
        leaks: 0,
      },
    ]);
  });
});
