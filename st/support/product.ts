/**
 * The product the software-level tests (st/) reach from outside (docs/verification-plan.md, software
 * section). Not a test file: it matches none of the suites' test_files.
 *
 * It reuses, unchanged, the world of the integration tests (it/support/world.ts): the three
 * components wired as their composition roots wire them, and every external actor of the
 * architecture as the double it declares — the visitor and the browser's microphone and speakers
 * (capture), Gemini Live (voice-channel), the Gemini token source (token-source), the lead webhook
 * (validated-delivery), Loki (token-logs, lead-logs) and the Faro collector (browser-events). A test
 * acts and observes only there; it never calls a unit or reads a module of the product.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The software runs in the Node test environment the stack provides (Vitest; no DOM): what the
 *   visitor sees is the page CaptureApp renders, and what the visitor does goes through the
 *   controller, as the screens' onAction does (it/support/world.ts).
 * - Test data, not expectations: the world's brief, keys and credential windows; the decoy values
 *   of the security suite below.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { afterEach, beforeAll, vi } from 'vitest';
import { nextSelectView, type SelectInput, type SelectView } from '../../src/frontend/glass-select';
import type { JourneyState } from '../../src/frontend/journey-reducer';
import {
  ASSISTANT_AUDIO,
  BRIEF,
  installOutside,
  openBrowser,
  openWorld,
  serveBackends,
  startBackends,
  tearDown,
  waitForState,
  WEBHOOK_URL,
  type Backends,
  type ScriptedSession,
  type SinkMode,
  type World,
} from '../../it/support/world';

export * from '../../it/support/world';

let backends: Backends | undefined;

/**
 * Cold-starts both functions once per test file, outside every test (their modules and SDKs load
 * there), and undoes the outside after each test.
 */
export function useProduct(settings: Record<string, string | undefined> = {}): void {
  beforeAll(async () => {
    backends = await startBackends(settings);
  });
  afterEach(tearDown);
}

const started = (): Backends => {
  if (backends === undefined) throw new Error('useProduct() was not called in this test file');
  return backends;
};

/** A fresh page load of the whole product. */
export const open = (faroMode: SinkMode = 'available'): World => openWorld(started(), { faroMode });

/**
 * The whole product with the browser's network in the test's hands: `serve` answers each request of
 * the page, and may hand it on to the functions with `forward` (e.g. a server that never answers).
 */
export function openWith(
  serve: (
    path: string,
    request: Request,
    forward: (path: string, request: Request) => Promise<Response>,
  ) => Promise<Response>,
  faroMode: SinkMode = 'available',
): World {
  const outside = installOutside();
  const forward = serveBackends(started());
  return { ...openBrowser((path, request) => serve(path, request, forward), { faroMode }), outside };
}

/** A visitor past the contact step, on Correo Corporativo. */
export async function atEmail(world: World = open()): Promise<World> {
  await world.visitor.fillContact();
  return world;
}

/** A visitor past contact and email, on the first project question. */
export async function atQuestions(world: World = open()): Promise<World> {
  await world.visitor.fillContact();
  await world.visitor.fillEmail();
  return world;
}

/** A visitor with the eight fields captured and the message typed. */
export async function atMessage(world: World = open(), brief = BRIEF): Promise<World> {
  await world.visitor.captureAll(brief);
  return world;
}

/** A visitor with TU BRIEF on screen, about to confirm. */
export async function atReview(world: World = open(), brief = BRIEF): Promise<World> {
  await world.visitor.captureAll(brief);
  await world.visitor.review();
  return world;
}

/** Resolves once the current submission attempt is no longer pending. */
export const settled = (world: World, timeoutMs = 2000) =>
  waitForState(world.controller, (state) => state.mode !== 'submitting', timeoutMs);

/** Resolves once voice has closed with a recoverable error and the visitor is back in capture. */
export const recovered = (world: World) =>
  waitForState(world.controller, (state) => state.mode === 'capture' && state.voiceError !== null);

/** Whether every microphone track was stopped and every audio context closed. */
export const released = (world: World) =>
  world.audio.tracks.every((track) => track.stopped) && world.audio.contexts.every((context) => context.closed);

/** Each answer the frontend gave Gemini on the channel, as [call id, result]. */
export const results = (session: ScriptedSession) =>
  session.toolResponses.flatMap((reply) =>
    reply.functionResponses.map((answer) => [answer.id, answer.response.result]),
  );

export const leadCalls = (world: World) => world.network.calls.filter((call) => call.path === '/api/lead');

export const tokenCalls = (world: World) => world.network.calls.filter((call) => call.path === '/api/voice-token');

export const webhookPosts = (world: World) => world.outside.webhook.calls.filter((call) => call.method === 'POST');

/** The active project question's index, or the step when the visitor is not on a question. */
export const position = (world: World) => {
  const { step, questionIndex } = world.controller.getState();
  return step === 'question' ? questionIndex : step;
};

/** A promise that never settles: a party that never answers. */
export const never = <T>() => new Promise<T>(() => undefined);

/** Waits the given real time. */
export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The visitor's browser posting to one of the product's two endpoints, as any client can. */
export const post = (world: World, path: '/api/lead' | '/api/voice-token', body?: unknown) =>
  world.network.fetch(path, {
    method: 'POST',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });

/**
 * The whole product with a lead request altered in transit: its email made invalid, as a client that
 * skips the browser's validation would send it. The real frontend validates with the same catalog,
 * so only this way does the real lead-submitter answer a 4xx to the real frontend.
 */
export const openTampered = (faroMode: SinkMode = 'available') =>
  openWith(async (path, request, forward) => {
    if (path !== '/api/lead') return forward(path, request);
    const body = { ...((await request.json()) as Record<string, string>), email: 'ana@example' };
    return forward(
      path,
      new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }),
    );
  }, faroMode);

/**
 * The whole product with a lead-submitter that never answers the browser. With `processing`, the
 * request still reaches lead-submitter, which goes on and delivers it, but its answer is lost.
 */
export const openSilentLead = (options: { processing?: boolean; answered?: number } = {}) => {
  let seen = 0;
  return openWith((path, request, forward) => {
    if (path !== '/api/lead') return forward(path, request);
    seen += 1;
    if (seen <= (options.answered ?? 0)) return forward(path, request);
    if (options.processing) void forward(path, request);
    return never<Response>();
  });
};

/** The whole product with a token issuer that never answers the browser (voice stays starting). */
export const openSilentIssuer = () =>
  openWith((path, request, forward) => (path === '/api/voice-token' ? never<Response>() : forward(path, request)));

/** The webhook answering each delivery with `answer` (e.g. a 2xx without a body) in place of the world's receipt. */
export function webhookAnswers(world: World, answer: () => Response): void {
  const inner = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== WEBHOOK_URL) return inner(input, init);
    world.outside.webhook.calls.push({ url, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
    return answer();
  });
}

/** Keeps what `take` returns at the first journey state that satisfies `predicate`. */
export function snapshotOn<T>(world: World, predicate: (state: JourneyState) => boolean, take: () => T) {
  let seen: { value: T } | undefined;
  world.controller.subscribe(() => {
    if (seen === undefined && predicate(world.controller.getState())) seen = { value: take() };
  });
  return () => seen?.value;
}

/**
 * Holds Gemini Live's setupComplete of every session opened from now on, as a server still
 * configuring the session would; `release()` sends the held ones.
 */
export function holdSetup(world: World) {
  const held: (() => void)[] = [];
  const createClient = world.live.createClient.bind(world.live);
  world.live.createClient = (options) => {
    const client = createClient(options);
    const connect = client.live.connect.bind(client.live);
    client.live.connect = async (params) => {
      const session = (await connect(params)) as ScriptedSession;
      const receive = session.receive.bind(session);
      (session as { receive: (message: unknown) => void }).receive = (message) => {
        const setup = typeof message === 'object' && message !== null && 'setupComplete' in message;
        if (setup) held.push(() => receive(message));
        else receive(message);
      };
      return session;
    };
    return client;
  };
  return { release: () => held.splice(0).forEach((send) => send()) };
}

/** The approved catalogs of the project questions, in the order REQ-0052 lists them. */
export const CATALOGS = {
  projectType: ['landing', 'ecommerce', 'webapp', 'redesign', 'automation', 'other'],
  budget: ['lt10k', '10to20k', '20to30k', 'quote'],
  timeline: ['urgent', '1to3', '3to6', 'flexible'],
  industry: ['retail', 'health', 'education', 'realestate', 'tech', 'services', 'other'],
} as const;

/**
 * The visitor operating the active question's selector with keys and clicks. With no DOM in the
 * stack, the inputs go through the selector's own published rule (nextSelectView, what GlassSelect
 * applies on each key and click) over the question's catalog; an option chosen reaches the journey
 * as GlassSelect's onChoose does. Returns the selector's last view.
 */
export async function operateSelector(
  world: World,
  field: keyof typeof CATALOGS,
  inputs: readonly SelectInput[],
  view: SelectView = { open: false, highlighted: 0 },
): Promise<SelectView> {
  const options = CATALOGS[field];
  let current = view;
  for (const input of inputs) {
    const step = nextSelectView(current, input, options.length);
    current = step.view;
    const code = step.chosen === null ? undefined : options[step.chosen];
    if (code !== undefined) await world.visitor.choose(field, code);
  }
  return current;
}

// ---------------------------------------------------------------------------------------------
// The security suite: decoy data and the count of leaks.
// ---------------------------------------------------------------------------------------------

/** Decoy values the visitor gives (test data): each long enough to be found inside any text. */
export const CANARY_BRIEF = {
  name: 'Canario Nombre Qx7Zr',
  phone: '+52 55 7310 4486',
  company: 'Canario Empresa Qx7Zr',
  email: 'canario.qx7zr@example.com',
  projectType: 'ecommerce',
  budget: '20to30k',
  timeline: 'urgent',
  industry: 'education',
  message: 'Canario mensaje confidencial Qx7Zr',
} as const;

/** Decoy credentials the functions are configured with (test data). */
export const CANARY_SETTINGS = {
  GEMINI_API_KEY: 'canary-gemini-key-Qx7Zr-not-real',
  LEAD_WEBHOOK_SECRET: 'canary-webhook-secret-Qx7Zr-not-real',
  LOKI_TOKEN: 'canary-loki-token-Qx7Zr-not-real',
} as const;

/**
 * The protected values a telemetry item must never carry: the decoy brief (the catalog codes too),
 * the world's brief (its email is in the page address the Faro SDK attaches as metadata), the decoy
 * credentials, the credentials the token source issued and the audio that crossed the channel both
 * ways (the visitor's chunks and the assistant's).
 */
export function protectedValues(world: World, sessions: readonly ScriptedSession[] = world.live.sessions): string[] {
  const audio = sessions.flatMap((session) => session.audio.map((chunk) => JSON.stringify(chunk)));
  const values = [
    ...Object.values(CANARY_BRIEF),
    BRIEF.email,
    ...Object.values(CANARY_SETTINGS),
    ...world.outside.gemini.issued,
    ASSISTANT_AUDIO,
    ...audio.flatMap((chunk) => chunk.match(/[A-Za-z0-9+/=]{24,}/g) ?? []),
  ];
  // A value written into an address is still the value: its URL-encoded form counts as well.
  return [...new Set(values.flatMap((value) => [value, encodeURIComponent(value)]))];
}

/** Every string value and key of a telemetry item, however deep. */
function leaves(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(leaves);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, inner]) => [key, ...leaves(inner)]);
  }
  return [];
}

/**
 * Leaks: one per (telemetry item, protected value) pair where the item carries the value — inside any
 * string of it for a value of 8 characters or more, as a whole string for a shorter one (a catalog
 * code), so a short code is not found by chance inside a technical word.
 */
export function countLeaks(items: readonly unknown[], values: readonly string[]): number {
  const unique = [...new Set(values.filter((value) => value !== ''))];
  return items.reduce<number>((total, item) => {
    const strings = leaves(item);
    const found = unique.filter((value) =>
      value.length >= 8 ? strings.some((text) => text.includes(value)) : strings.includes(value),
    );
    return total + found.length;
  }, 0);
}

/** The Faro items of one flow that reached the collector, each event with the metadata it carried. */
export const faroItems = (world: World, flow: string) =>
  world.faro.events
    .map((event, index) => ({ event, meta: world.faro.metas[index] }))
    .filter((item) => item.event.event.startsWith(`tbo.${flow}.`));

/** The function's log lines of one flow, as Loki received them and as written to standard output. */
export const logItems = (world: World, flow: string) =>
  [...world.outside.lokiLines(), ...world.outside.stdout].filter((line) => line.event.startsWith(`tbo.${flow}.`));

const SECURITY_MEASUREMENTS = resolve('reports/security/measurements');

/**
 * Writes the leaks counted so far for one requirement (measurements.v1, unit `filtraciones` as its
 * threshold writes it) to its own file in the security suite's measurements folder.
 */
export function recordLeaks(requirement: string, value: number): void {
  const path = resolve(SECURITY_MEASUREMENTS, `${requirement}.json`);
  mkdirSync(dirname(path), { recursive: true });
  const measurements = [{ requirement, value, unit: 'filtraciones' }];
  writeFileSync(path, `${JSON.stringify({ contract: 'measurements.v1', measurements }, null, 2)}\n`);
}
