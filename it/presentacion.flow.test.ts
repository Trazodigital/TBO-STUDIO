/**
 * Integration test of flow presentacion (docs/diagrams/presentacion.sequence.json,
 * presentacion.invariants.yaml), added by change request #44.
 *
 * @flow[presentacion]
 *
 * Follows the flow's messages across the real units of frontend, the flow's only component: the page is
 * wired as src/main.tsx wires it (it/support/world.ts, openLanding) — landing-page around the real
 * capture-app, page-scroller, background-video's driver and the one flow-telemetry they share — and the
 * visitor acts as the page's controls do: the inquiry through the capture controller, the arrows, links
 * and menu through landing-page's `act`. Only the outside is doubled: the in-memory telemetry sink at
 * Faro (browser-events), the scripted visitor (capture), and the browser's own objects (the <video>, the
 * window's scroll and the reduced-motion query).
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - The presentation calls no service (REQ-0245), so the browser's network answers nothing: any call to
 *   it is a failure of the test. The frontend is tested alone, as the order's step "frontend alone".
 * - The video's result is held until the test asks the scripted browser for it: tbo.presentacion.start
 *   is emitted when the page is created, before anything can be typed, so the canary data is typed
 *   before the video's result, and the end or error is emitted with the data in the inquiry (REQ-0266).
 * - "Autoplay blocked" is play() refused with NotAllowedError; "video not loading" is the element's
 *   error event, play() then refused with NotSupportedError (D24, ADR-0020). A load that stalls for
 *   good emits only the start (ADR-0020) and is not a sample of REQ-0260.
 * - The rules each unit already shows (the fade, one panel per gesture, centring, the menu's focus, the
 *   FAQ) are not repeated: this file tests the page's interactions across the units once.
 * - REQ-0260 is measured over the four page loads of its sample; REQ-0267 counts, as REQ-0190 does in
 *   recorrido-general, the runs whose observable result differs from the available sink's, over the
 *   same four loads, with a failing and with an indefinitely pending sink. REQ-0266 is measured by the
 *   security suite (instrument security); it is asserted here over the same four loads.
 * - The canary data is test data, as CANARY_BRIEF is in the software suite.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { FieldKey } from '../src/frontend/field-catalog';
import {
  LAYOUT,
  countAlterations,
  emittedShare,
  eventsOf,
  openLanding,
  recordMeasurement,
  settle,
  tearDown,
  type FaroEvent,
  type Landing,
  type SinkMode,
  type VideoScript,
} from './support/world';

afterEach(tearDown);

/** Decoy data typed in the inquiry before the video's result (test data). */
const CANARY: Readonly<Record<FieldKey, string>> = {
  name: 'Canario Nombre Pz4Kw',
  phone: '+52 55 7310 4486',
  company: 'Canario Empresa Pz4Kw',
  email: 'canario.pz4kw@example.com',
  projectType: 'ecommerce',
  budget: '20to30k',
  timeline: 'urgent',
  industry: 'education',
  message: 'Canario mensaje confidencial Pz4Kw',
};

/** The presentation calls no service: the browser's network answers nothing. */
const noService = () => Promise.resolve(new Response('Not Found', { status: 404 }));

/** One page load of REQ-0260's sample, and the events it must emit after the start. */
interface Load {
  readonly name: string;
  readonly video: VideoScript;
  readonly reducedMotion: boolean;
  readonly closing: { event: string; outcome?: string };
}

const LOADS: readonly Load[] = [
  { name: 'video playing', video: 'plays', reducedMotion: false, closing: { event: 'tbo.presentacion.end' } },
  {
    name: 'video not loading',
    video: 'unavailable',
    reducedMotion: false,
    closing: { event: 'tbo.presentacion.error', outcome: 'video_unavailable' },
  },
  {
    name: 'autoplay blocked',
    video: 'blocked',
    reducedMotion: false,
    closing: { event: 'tbo.presentacion.error', outcome: 'autoplay_blocked' },
  },
  { name: 'reduced motion', video: 'plays', reducedMotion: true, closing: { event: 'tbo.presentacion.end' } },
];

const open = (load: Load, faroMode: SinkMode = 'available') =>
  openLanding(noService, { faroMode, reducedMotion: load.reducedMotion, video: load.video });

/** The browser gives the video's result; a refused play() is reported once its promise settles. */
async function videoResult(page: Landing): Promise<void> {
  page.video.result();
  await settle();
}

/** The visitor types the canary data in the inquiry, up to the message. */
const typeCanary = (page: Landing) => page.visitor.captureAll(CANARY);

/** The presentation's events at Faro, and the metadata each one was sent with. */
function presentationItems(page: Landing): { events: FaroEvent[]; metas: Record<string, unknown>[] } {
  const at = page.faro.events.flatMap((event, index) => (event.event.startsWith('tbo.presentacion.') ? [index] : []));
  return { events: at.map((index) => page.faro.events[index]!), metas: at.map((index) => page.faro.metas[index]!) };
}

describe('presentacion — the page around the inquiry', () => {
  it('opens on the panel TBO STUDIO over the playing video, the navbar on top, then the inquiry, advantages, questions and footer (step-1, step-2, INV-1, INV-2)', async () => {
    const page = open(LOADS[0]!);
    await videoResult(page);
    const html = page.landingPage();
    const at = (text: string) => html.indexOf(text);
    expect([page.video.calls, page.video.playbackRate, page.video.defaultPlaybackRate]).toEqual([['play'], 0.34, 0.34]);
    const order = [
      '<video',
      'id="inicio"',
      'TBO STUDIO',
      'Captura leads en tiempo real',
      'ESTA WEB AHORA ESCUCHA.',
      'LA VOZ DEL FUTURO, TRABAJANDO HOY.',
      'id="captura"',
      'name="name"',
      'id="ventajas"',
      'id="preguntas"',
      '<footer',
    ].map(at);
    expect(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]!))).toBe(true);
    expect(page.window.moves).toEqual([]);
  });

  it('keeps every text, link and field over #0D1722, and the inquiry working, when the video does not load or is blocked (step-3, INV-2)', async () => {
    const playing = open(LOADS[0]!);
    await videoResult(playing);
    for (const load of [LOADS[1]!, LOADS[2]!]) {
      const page = open(load);
      await videoResult(page);
      expect(page.landingPage()).toBe(playing.landingPage());
      expect(page.landingPage()).toContain('background-color:#0D1722');
      await page.visitor.fillContact(CANARY);
      expect([page.controller.getState().step, page.controller.getState().values.name]).toEqual(['email', CANARY.name]);
    }
  });

  it('takes the visitor to the inquiry by the panel arrow, to a section by the menu, and locks the page while the menu is open, changing nothing of the inquiry (step-6, step-7, step-13..20, INV-11, INV-12)', async () => {
    const page = open(LOADS[0]!);
    await page.visitor.fillContact(CANARY);
    const inquiry = page.controller.getState();
    page.landing.act({ type: 'go', section: 'captura' }); // the arrow of the second or third panel
    page.landing.act({ type: 'menu-open' });
    const whileOpen = [page.landing.getState().menuOpen, page.window.overflow()];
    page.landing.act({ type: 'go', section: 'ventajas' }); // a section chosen in the menu
    page.landing.act({ type: 'menu-open' });
    page.landing.act({ type: 'menu-close' }); // Cerrar or Escape: the page stays where it was
    expect(whileOpen).toEqual([true, 'hidden']);
    expect([page.landing.getState().menuOpen, page.window.overflow()]).toEqual([false, '']);
    expect(page.window.moves).toEqual([
      { top: LAYOUT.captura.top, behavior: 'smooth' },
      { top: LAYOUT.ventajas.top, behavior: 'smooth' },
    ]);
    expect(page.window.focused).toEqual(['captura', 'ventajas']);
    expect([page.controller.getState(), page.network.calls, page.live.connects]).toEqual([inquiry, [], []]);
  });

  it('holds the video paused with reduced motion, at load and on change, without losing the typed data (step-11, step-12, INV-7)', async () => {
    const page = open(LOADS[3]!);
    await page.visitor.fillContact(CANARY);
    const atLoad = [...page.video.calls];
    page.motion.change(false);
    page.motion.change(true);
    expect([atLoad, page.video.calls]).toEqual([['pause'], ['pause', 'play', 'pause']]);
    expect([page.landing.getState().reducedMotion, page.controller.getState().values.name]).toEqual([
      true,
      CANARY.name,
    ]);
    expect(page.motion.queries).toEqual(['(prefers-reduced-motion: reduce)']);
  });
});

describe('presentacion — observability', () => {
  /** @sdoc[REQ-0260] */
  it('emits tbo.presentacion.start before anything can be typed, then one tbo.presentacion.end when the video plays or is held paused, or one tbo.presentacion.error with its code in place of tbo.presentacion.end, per page load (REQ-0260)', async () => {
    const shares: number[] = [];
    const loadIds: (string | undefined)[] = [];
    for (const load of LOADS) {
      const page = open(load);
      const beforeTyping = eventsOf(page.faro.events, 'presentacion').map((event) => event.event);
      await typeCanary(page);
      await videoResult(page);
      // Later outcomes of the same load find the attempt closed: a video that plays once reduced motion
      // is turned off, or fails after its first result.
      page.motion.change(false);
      page.video.script = 'plays';
      await videoResult(page);
      page.video.fire('error');
      const events = eventsOf(page.faro.events, 'presentacion');
      const expected = [{ event: 'tbo.presentacion.start' }, load.closing];
      shares.push(emittedShare(events, expected, 'REQ-0260'));
      loadIds.push(events[0]?.correlation_id);
      // With reduced motion at load the video is held paused on purpose: the end comes at once (D24).
      expect(beforeTyping, load.name).toEqual(expected.slice(0, load.reducedMotion ? 2 : 1).map(({ event }) => event));
      expect(
        events.map(({ event, requirement, outcome }) => ({ event, requirement, outcome })),
        load.name,
      ).toEqual(expected.map((wanted) => ({ outcome: undefined, ...wanted, requirement: 'REQ-0260' })));
      expect(new Set(events.map((event) => event.correlation_id)).size, load.name).toBe(1);
    }
    const share = shares.reduce((sum, value) => sum + value, 0) / shares.length;
    recordMeasurement('presentacion', 'REQ-0260', share, '%');
    expect(new Set(loadIds).size).toBe(LOADS.length);
    expect(share).toBe(100);
  });

  /** @sdoc[REQ-0266] */
  it("carries no canary value, field, audio, token or key in tbo.presentacion.start, tbo.presentacion.end or tbo.presentacion.error, the video's result held until the canary data is typed (REQ-0266)", async () => {
    const canaries = [...new Set(Object.values(CANARY).flatMap((value) => [value, encodeURIComponent(value)]))];
    for (const load of LOADS) {
      const page = open(load);
      await typeCanary(page);
      const heldOpen = eventsOf(page.faro.events, 'presentacion').length;
      await videoResult(page);
      const { events, metas } = presentationItems(page);
      const sent = JSON.stringify([events, metas]);
      expect([heldOpen, events.length], load.name).toEqual([load.reducedMotion ? 2 : 1, 2]);
      expect(
        canaries.filter((canary) => sent.includes(canary)),
        load.name,
      ).toEqual([]);
      expect(
        events.every((event) =>
          Object.keys(event).every((key) => ['event', 'requirement', 'correlation_id', 'outcome'].includes(key)),
        ),
        load.name,
      ).toBe(true);
      expect(
        metas.every((meta) => JSON.stringify(meta) === '{"app":{"name":"tbo-capture"}}'),
        load.name,
      ).toBe(true);
    }
  });

  /** @sdoc[REQ-0267] */
  it('opens and goes through the page, and keeps the inquiry, the same and without waiting when Faro fails or never answers (REQ-0267)', async () => {
    let altered = 0;
    let failingUnavailable: Landing | undefined;
    for (const load of LOADS) {
      altered += await countAlterations(async (mode: SinkMode) => {
        const page = open(load, mode);
        await page.visitor.fillContact(CANARY);
        await videoResult(page);
        page.landing.act({ type: 'go', section: 'captura' });
        page.landing.act({ type: 'menu-open' });
        page.landing.act({ type: 'menu-close' });
        await page.visitor.fillEmail(CANARY);
        if (mode === 'failing' && load.video === 'unavailable') failingUnavailable = page;
        return {
          html: page.landingPage(),
          view: page.landing.getState(),
          inquiry: page.controller.getState(),
          moves: page.window.moves,
          overflow: page.window.overflow(),
          video: page.video.calls,
          calls: page.network.calls.length,
        };
      });
    }
    recordMeasurement('presentacion', 'REQ-0267', altered, 'alteraciones');
    expect(altered).toBe(0);
    // A failing sink and a video that does not load: the content stays whole over #0D1722 and the inquiry
    // is available.
    const page = failingUnavailable!;
    expect([
      page.landingPage().includes('background-color:#0D1722'),
      page.landingPage().includes('id="captura"'),
      page.controller.getState().step,
    ]).toEqual([true, true, 'question']);
  });
});
