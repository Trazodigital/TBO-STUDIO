/**
 * The world the component and integration tests run in (docs/verification-plan.md, integration
 * section): every external actor of the architecture as the test double it declares, and the three
 * product components wired as their composition roots wire them. Not a test file: it matches none
 * of the integration suite's test_files.
 *
 * Doubles, one per interface of docs/architecture/architecture.md:
 * - fake Gemini token source (token-source): an in-memory Gemini `auth_tokens` endpoint behind the
 *   global fetch the @google/genai 3.2.0 SDK calls, so token-issuer's real SDK client and adapter
 *   run in front of it.
 * - fake lead webhook (validated-delivery): an in-memory Apps Script Web App behind the global
 *   fetch; a receipt comes, as Apps Script's does, through one 302 to script.googleusercontent.com.
 * - in-memory log sink (token-logs, lead-logs): an in-memory Loki push endpoint behind the global
 *   fetch, plus the structured lines the composition roots write to standard output.
 * - in-memory telemetry sink (browser-events): the `initializeFaro` seam of flow-telemetry; it runs
 *   the frontend's own `beforeSend` on each item, as the Faro SDK's transport does, and keeps what
 *   passes.
 * - scripted Gemini Live session (voice-channel): the GoogleGenAI client factory of live-channel.
 * - scripted visitor (capture): the visitor's actions through the controller (what the screens'
 *   `onAction` calls), and the browser's microphone and speakers through audio-io's AudioBrowser.
 * - stub token issuer and stub lead submitter (token-request, lead-request): canned answers of
 *   /api/voice-token and /api/lead, used by the frontend's component test only.
 *
 * Browser objects of the presentation (change request #44), which crosses no interface of its own
 * (architecture, frontend): the scripted <video> behind background-video's driver, the scripted
 * window behind page-scroller's ScrollPort and the scripted prefers-reduced-motion query of
 * landing-page, replaced as the audio devices are.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - src/main.tsx needs a DOM (document, navigator, AudioContext) the stack's Node test environment
 *   has not, so the frontend is wired here exactly as main.tsx wires it — the same factories with the
 *   same arguments — replacing only the browser objects: fetch, the audio devices, the GoogleGenAI
 *   client and initializeFaro.
 * - The Vercel runtime is replaced by its request context (`Symbol.for('@vercel/request-context')`,
 *   read by @vercel/functions): `waitUntil` keeps the after-response log push so a test can await it;
 *   no deadline is set, so each function uses its own maxDuration.
 * - The browser's fetch reaches the two functions in process: `/api/voice-token` and `/api/lead` are
 *   handed to the default export of src/api/voice-token.ts and src/api/lead.ts, and an aborted
 *   signal rejects the browser's wait as a browser does; the function never sees that signal.
 * - Values nobody gave are test data, not expectations: the Gemini key, the webhook secret, the Loki
 *   credentials, the credential windows (60 s, 1800 s) and the brief below.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { vi } from 'vitest';
import {
  createAudioIo,
  type AudioBrowser,
  type AudioContextLike,
  type MediaStreamLike,
  type WorkletNodeLike,
} from '../../src/frontend/audio-io';
import { createVideoDriver, type VideoElementLike } from '../../src/frontend/background-video';
import { CaptureApp, createCaptureController, type CaptureController } from '../../src/frontend/capture-app';
import type { FieldKey } from '../../src/frontend/field-catalog';
import {
  createFlowTelemetry,
  type FaroConfig,
  type FaroLike,
  type FlowTelemetry,
} from '../../src/frontend/flow-telemetry';
import type { JourneyState, VisitorAction } from '../../src/frontend/journey-reducer';
import {
  createLandingPage,
  LandingPage,
  type LandingPageController,
  type MediaQueryListLike,
  type SectionId,
} from '../../src/frontend/landing-page';
import { createLeadClient } from '../../src/frontend/lead-client';
import {
  connectLiveChannel,
  type GenAiClientLike,
  type LiveCallbacks,
  type LiveSessionLike,
} from '../../src/frontend/live-channel';
import { createPageScroller, type ScrollPort } from '../../src/frontend/page-scroller';
import { createVoiceSession } from '../../src/frontend/voice-session';

export const ORIGIN = 'https://tbo.example.test';
export const GEMINI_AUTH_TOKENS_URL = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens';
export const WEBHOOK_URL = 'https://script.google.com/macros/s/it-deployment-not-real/exec';
export const WEBHOOK_ECHO_URL = 'https://script.googleusercontent.com/macros/echo?user_content_key=it-receipt';
export const LOKI_PUSH_URL = 'https://logs.example.test/loki/api/v1/push';
export const FARO_URL = 'https://faro-collector.example.test/collect/it-app-key';

export const GEMINI_API_KEY = 'it-gemini-api-key-not-real';
export const WEBHOOK_SECRET = 'it-webhook-secret-not-real';

/** The settings both functions read at cold start (docs/configuration.md). */
export const BACKEND_ENV: Readonly<Record<string, string>> = {
  GEMINI_API_KEY,
  GEMINI_TOKEN_SESSION_START_WINDOW_SECONDS: '60',
  GEMINI_TOKEN_EXPIRY_SECONDS: '1800',
  LEAD_WEBHOOK_URL: WEBHOOK_URL,
  LEAD_WEBHOOK_SECRET: WEBHOOK_SECRET,
  LOKI_PUSH_URL,
  LOKI_USER: 'it-loki-user',
  LOKI_TOKEN: 'it-loki-token-not-real',
};

/** A complete brief, as the visitor gives it (test data). */
export const BRIEF: Readonly<Record<FieldKey, string>> = {
  name: 'Ana López',
  phone: '+52 55 1234 5678',
  company: 'Acme',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: '10to20k',
  timeline: '1to3',
  industry: 'retail',
  message: 'Necesitamos una landing para el lanzamiento.',
};

/** How a log or telemetry receiver behaves: answers, fails at once, or never answers. */
export type SinkMode = 'available' | 'failing' | 'pending';

const never = <T>() => new Promise<T>(() => undefined);

const delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Lets every queued callback and timer of 0 ms run. */
export async function settle(): Promise<void> {
  for (let round = 0; round < 3; round += 1) await delay(0);
}

/** A promise that rejects with the signal's reason once it aborts, as a browser's fetch does. */
function abortable<T>(work: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((done, fail) => {
    if (signal.aborted) fail(signal.reason);
    signal.addEventListener('abort', () => fail(signal.reason), { once: true });
    work.then(done, fail);
  });
}

// ---------------------------------------------------------------------------------------------
// The outside of the two functions: Gemini, the lead webhook, Loki and the Vercel runtime.
// ---------------------------------------------------------------------------------------------

/** One structured log line, as Loki or standard output received it. */
export interface LogLine {
  readonly event: string;
  readonly requirement: string;
  readonly correlation_id: string;
  readonly component: string;
  readonly [field: string]: unknown;
}

export interface GeminiTokenCall {
  readonly url: string;
  readonly apiKey: string | null;
  readonly body: Record<string, unknown>;
}

export interface WebhookCall {
  readonly url: string;
  readonly method: string;
  readonly body: string;
}

/** issue: a credential; busy: HTTP 429; silent: never answers (the SDK's own timeout ends the wait). */
export type TokenScript = 'issue' | 'busy' | 'silent';

/** receipt: 302 then a JSON success, as Apps Script; server-error: HTTP 500; silent: never answers. */
export type WebhookScript = 'receipt' | 'server-error' | 'silent';

export interface Outside {
  readonly gemini: { script: TokenScript; readonly calls: GeminiTokenCall[]; readonly issued: string[] };
  readonly webhook: { script: WebhookScript; readonly calls: WebhookCall[] };
  readonly loki: { mode: SinkMode; readonly pushes: { authorization: string | null; lines: LogLine[] }[] };
  /** Every line Loki received, in order. */
  lokiLines(): LogLine[];
  /** Every structured line the functions wrote to standard output. */
  readonly stdout: LogLine[];
  /** Outbound calls to an address no double answers. */
  readonly unexpected: string[];
  /** The work the functions handed to waitUntil. */
  readonly background: Promise<unknown>[];
  /** Waits for the log pushes handed to waitUntil; a pending Loki is not waited for. */
  flushBackground(): Promise<void>;
}

const REQUEST_CONTEXT = Symbol.for('@vercel/request-context');

/** Standard output's own write, taken before any test replaces it. */
const writeToStdout = process.stdout.write.bind(process.stdout) as (...args: unknown[]) => boolean;

const asLogLine = (text: string): LogLine | null => {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return null;
    return typeof (value as { event?: unknown }).event === 'string' ? (value as LogLine) : null;
  } catch {
    return null;
  }
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function answerGemini(outside: Outside, request: Request, signal: AbortSignal | null): Promise<Response> {
  const body = JSON.parse(await request.text()) as Record<string, unknown>;
  outside.gemini.calls.push({ url: request.url, apiKey: request.headers.get('x-goog-api-key'), body });
  if (outside.gemini.script === 'busy') {
    return json(429, { error: { code: 429, message: 'Resource exhausted.', status: 'RESOURCE_EXHAUSTED' } });
  }
  if (outside.gemini.script === 'silent') return abortable(never<Response>(), signal);
  const name = `auth_tokens/it-credential-${outside.gemini.issued.length + 1}`;
  outside.gemini.issued.push(name);
  return json(200, { name });
}

async function answerWebhook(outside: Outside, request: Request, signal: AbortSignal | null): Promise<Response> {
  outside.webhook.calls.push({ url: request.url, method: request.method, body: await request.text() });
  if (outside.webhook.script === 'silent') return abortable(never<Response>(), signal);
  if (outside.webhook.script === 'server-error') return json(500, { error: 'internal' });
  if (request.url === WEBHOOK_URL) return new Response(null, { status: 302, headers: { Location: WEBHOOK_ECHO_URL } });
  return json(200, { ok: true });
}

async function answerLoki(outside: Outside, request: Request): Promise<Response> {
  if (outside.loki.mode === 'failing') throw new TypeError('fetch failed: Loki unreachable');
  const lines: LogLine[] = [];
  const pushed = JSON.parse(await request.text()) as { streams: { values: [string, string][] }[] };
  for (const stream of pushed.streams) {
    for (const [, text] of stream.values) {
      const line = asLogLine(text);
      if (line !== null) lines.push(line);
    }
  }
  outside.loki.pushes.push({ authorization: request.headers.get('authorization'), lines });
  if (outside.loki.mode === 'pending') return never<Response>();
  return new Response(null, { status: 204 });
}

const pathOf = (url: string) => {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}`;
};

/**
 * Installs the outside of the functions for one test: the global fetch answered by the doubles,
 * the Vercel request context and the capture of standard output. Undone by tearDown().
 */
export function installOutside(): Outside {
  const outside: Outside = {
    gemini: { script: 'issue', calls: [], issued: [] },
    webhook: { script: 'receipt', calls: [] },
    loki: { mode: 'available', pushes: [] },
    lokiLines: () => outside.loki.pushes.flatMap((push) => push.lines),
    stdout: [],
    unexpected: [],
    background: [],
    async flushBackground() {
      if (outside.loki.mode === 'pending') return;
      await Promise.allSettled(outside.background);
    },
  };

  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
    const target = pathOf(request.url);
    if (target === GEMINI_AUTH_TOKENS_URL) return answerGemini(outside, request, signal);
    if (target === pathOf(WEBHOOK_URL) || target === pathOf(WEBHOOK_ECHO_URL)) {
      return answerWebhook(outside, request, signal);
    }
    if (target === LOKI_PUSH_URL) return answerLoki(outside, request);
    outside.unexpected.push(request.url);
    throw new TypeError(`fetch failed: no route to ${request.url}`);
  });

  (globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT] = {
    get: () => ({ waitUntil: (work: Promise<unknown>) => void outside.background.push(work) }),
  };

  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
    const text = String(chunk);
    const line = asLogLine(text);
    if (line !== null) outside.stdout.push(line);
    // The functions' own lines (events and push diagnostics) are kept here; anything else goes on.
    return line !== null || text.includes('"component":') ? true : writeToStdout(chunk, ...rest);
  }) as typeof process.stdout.write);

  return outside;
}

/** Undoes installOutside(). */
export function tearDown(): void {
  delete (globalThis as Record<symbol, unknown>)[REQUEST_CONTEXT];
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
}

// ---------------------------------------------------------------------------------------------
// The two functions, through their composition roots.
// ---------------------------------------------------------------------------------------------

export interface FunctionHandler {
  fetch(request: Request): Promise<Response>;
}

export interface Backends {
  readonly voiceToken: FunctionHandler;
  readonly lead: FunctionHandler;
}

/**
 * A cold start of both functions: fresh modules, which read the given settings once, at import.
 * The settings are unstubbed afterwards; the functions keep what they read (their modes never change).
 */
export async function startBackends(overrides: Record<string, string | undefined> = {}): Promise<Backends> {
  vi.resetModules();
  try {
    for (const [name, value] of Object.entries({ ...BACKEND_ENV, ...overrides })) vi.stubEnv(name, value);
    const [voiceToken, lead] = await Promise.all([import('../../src/api/voice-token'), import('../../src/api/lead')]);
    return { voiceToken: voiceToken.default, lead: lead.default };
  } finally {
    vi.unstubAllEnvs();
  }
}

/** A request to one function, as the browser sends it. */
export const postTo = (path: '/api/voice-token' | '/api/lead', body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });

// ---------------------------------------------------------------------------------------------
// The browser side: its network, Faro, Gemini Live, the audio devices and the visitor.
// ---------------------------------------------------------------------------------------------

/** What the frontend asked of the network and what came back. */
export interface BrowserCall {
  readonly path: string;
  readonly method: string;
  readonly body: string;
  status?: number;
  correlationId?: string | null;
  /** The JSON body of the answer, as the function sent it. */
  answer?: unknown;
}

export interface BrowserNetwork {
  /** When true, every request fails before reaching a function, as with the network down. */
  offline: boolean;
  readonly calls: BrowserCall[];
  readonly fetch: typeof fetch;
}

/** The browser's fetch, handing each request of the page's origin to `serve`. */
export function createBrowserNetwork(serve: (path: string, request: Request) => Promise<Response>, trace: string[]) {
  const network: BrowserNetwork = {
    offline: false,
    calls: [],
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(input instanceof Request ? input.url : String(input), ORIGIN);
      const method = init?.method ?? 'GET';
      const call: BrowserCall = { path: url.pathname, method, body: typeof init?.body === 'string' ? init.body : '' };
      network.calls.push(call);
      trace.push(`${method} ${url.pathname}`);
      if (network.offline) throw new TypeError('Failed to fetch');
      const request = new Request(url, { method, headers: init?.headers, body: init?.body ?? null });
      const response = await abortable(serve(url.pathname, request), init?.signal);
      call.status = response.status;
      call.correlationId = response.headers.get('x-correlation-id');
      call.answer = await response
        .clone()
        .json()
        .catch(() => null);
      return response;
    },
  };
  return network;
}

/** The two functions, reached in process at their paths. */
export const serveBackends =
  (backends: Backends) =>
  (path: string, request: Request): Promise<Response> => {
    if (path === '/api/voice-token') return backends.voiceToken.fetch(request);
    if (path === '/api/lead') return backends.lead.fetch(request);
    return Promise.resolve(new Response('Not Found', { status: 404 }));
  };

/** One Faro event as the collector would receive it: the event name and its attributes. */
export interface FaroEvent {
  readonly event: string;
  readonly requirement?: string;
  readonly correlation_id?: string;
  readonly outcome?: string;
}

export interface FaroSink {
  mode: SinkMode;
  readonly configs: FaroConfig[];
  readonly events: FaroEvent[];
  /** The metadata of each item that passed beforeSend. */
  readonly metas: Record<string, unknown>[];
  initializeFaro(config: FaroConfig): FaroLike;
}

/** The in-memory telemetry sink: the frontend's beforeSend runs on each item, as in the Faro SDK. */
export function createFaroSink(): FaroSink {
  const sink: FaroSink = {
    mode: 'available',
    configs: [],
    events: [],
    metas: [],
    initializeFaro(config) {
      sink.configs.push(config);
      return {
        api: {
          pushEvent(name, attributes) {
            if (sink.mode === 'failing') throw new Error('Faro collector unreachable');
            const item = {
              type: 'event',
              payload: { name, attributes: { ...(attributes ?? {}) } },
              meta: { page: { url: `${ORIGIN}/?email=${encodeURIComponent(BRIEF.email)}` }, session: { id: 'it' } },
            };
            const passed = config.beforeSend(item);
            if (passed !== null) {
              sink.events.push({ event: passed.payload.name ?? '', ...passed.payload.attributes });
              sink.metas.push(passed.meta);
            }
            // An indefinitely pending transport: the push never completes.
            if (sink.mode === 'pending') return never<void>() as unknown as void;
          },
        },
      };
    },
  };
  return sink;
}

/** One scripted Gemini Live session: what the frontend sent, and the server's messages to send. */
export interface ScriptedSession extends LiveSessionLike {
  readonly apiKey: string;
  readonly apiVersion: string;
  readonly model: string;
  readonly config: Record<string, unknown> | undefined;
  readonly audio: unknown[];
  readonly contexts: { turns: { role: string; parts: { text: string }[] }[]; turnComplete: boolean }[];
  readonly toolResponses: { functionResponses: { id: string; name: string; response: { result: string } }[] }[];
  closed: boolean;
  receive(message: unknown): void;
  toolCall(id: string, campo: unknown, valor: unknown): void;
  speak(base64Pcm16: string): void;
  goAway(): void;
  drop(): void;
}

/** ready: the session opens and sends setupComplete; refuse: the handshake fails (e.g. a 429). */
export type LiveScript = 'ready' | 'refuse';

export interface ScriptedGeminiLive {
  script: LiveScript;
  readonly connects: { apiKey: string; apiVersion: string }[];
  readonly sessions: ScriptedSession[];
  createClient(options: { apiKey: string; httpOptions: { apiVersion: string } }): GenAiClientLike;
  /** The last session opened. */
  last(): ScriptedSession;
}

export function createScriptedGeminiLive(trace: string[]): ScriptedGeminiLive {
  const live: ScriptedGeminiLive = {
    script: 'ready',
    connects: [],
    sessions: [],
    last() {
      const session = live.sessions.at(-1);
      if (session === undefined) throw new Error('no Gemini Live session was opened');
      return session;
    },
    createClient(options) {
      return {
        live: {
          connect: async (params: { model: string; config?: Record<string, unknown>; callbacks: LiveCallbacks }) => {
            live.connects.push({ apiKey: options.apiKey, apiVersion: options.httpOptions.apiVersion });
            trace.push('live:connect');
            if (live.script === 'refuse') throw new Error('WebSocket handshake failed: 429 Too Many Requests');
            const session: ScriptedSession = {
              apiKey: options.apiKey,
              apiVersion: options.httpOptions.apiVersion,
              model: params.model,
              config: params.config,
              audio: [],
              contexts: [],
              toolResponses: [],
              closed: false,
              sendRealtimeInput: (input) => void session.audio.push(input),
              sendClientContent: (content) => void session.contexts.push(content as ScriptedSession['contexts'][0]),
              sendToolResponse: (reply) =>
                void session.toolResponses.push(reply as ScriptedSession['toolResponses'][0]),
              close: () => {
                session.closed = true;
                trace.push('live:close');
              },
              receive: (message) => params.callbacks.onmessage(message),
              toolCall: (id, campo, valor) =>
                session.receive({
                  toolCall: { functionCalls: [{ id, name: 'llenar_campo', args: { campo, valor } }] },
                }),
              speak: (data) =>
                session.receive({
                  serverContent: { modelTurn: { parts: [{ inlineData: { data, mimeType: 'audio/pcm' } }] } },
                }),
              goAway: () => session.receive({ goAway: { timeLeft: '0s' } }),
              drop: () => params.callbacks.onclose?.({ code: 1011, reason: 'internal error' }),
            };
            live.sessions.push(session);
            setTimeout(() => session.receive({ setupComplete: {} }), 0);
            return session;
          },
        },
      };
    },
  };
  return live;
}

/** grant: the visitor allows the microphone; deny: refuses it; none: there is no microphone. */
export type Permission = 'grant' | 'deny' | 'none';

export interface ScriptedAudio {
  permission: Permission;
  readonly browser: AudioBrowser;
  /** Every microphone track handed out, and whether it was stopped. */
  readonly tracks: { stopped: boolean }[];
  /** Every audio context created, and whether it was closed. */
  readonly contexts: { closed: boolean }[];
  /** Assistant chunks started on the speakers. */
  played: number;
  /** The visitor speaks: one 100 ms frame of 16 kHz samples reaches every open microphone node. */
  speak(): void;
}

export function createScriptedAudio(trace: string[]): ScriptedAudio {
  const nodes: WorkletNodeLike[] = [];
  const audio: ScriptedAudio = {
    permission: 'grant',
    tracks: [],
    contexts: [],
    played: 0,
    speak() {
      const frame = new Float32Array(1600).fill(0.25);
      nodes.forEach((node) => node.port.onmessage?.({ data: frame }));
    },
    browser: {
      async getUserMedia(): Promise<MediaStreamLike> {
        trace.push(`microphone:${audio.permission}`);
        if (audio.permission === 'deny') throw new DOMException('Permission denied', 'NotAllowedError');
        if (audio.permission === 'none') throw new DOMException('Requested device not found', 'NotFoundError');
        const track = { stopped: false, stop: () => void (track.stopped = true) };
        audio.tracks.push(track);
        return { getTracks: () => [track] };
      },
      createAudioContext(): AudioContextLike {
        const state = { closed: false };
        audio.contexts.push(state);
        return {
          currentTime: 0,
          destination: {},
          audioWorklet: { addModule: async () => undefined },
          createBuffer: (_channels, length) => ({ getChannelData: () => new Float32Array(length) }),
          createBufferSource: () => ({
            buffer: null,
            onended: null,
            connect: () => undefined,
            start: () => void (audio.played += 1),
            stop: () => undefined,
          }),
          createMediaStreamSource: () => ({ connect: () => undefined, disconnect: () => undefined }),
          close: async () => void (state.closed = true),
        };
      },
      createWorkletNode(): WorkletNodeLike {
        const node: WorkletNodeLike = {
          port: { onmessage: null },
          connect: () => undefined,
          disconnect: () => {
            const at = nodes.indexOf(node);
            if (at >= 0) nodes.splice(at, 1);
          },
        };
        nodes.push(node);
        return node;
      },
    },
  };
  return audio;
}

/** One base64 chunk of assistant audio: 2400 PCM16 samples at 24 kHz (test data). */
export const ASSISTANT_AUDIO = Buffer.from(new Uint8Array(4800).fill(1)).toString('base64');

/** The frontend's one flow telemetry, wired as src/main.tsx wires it, reaching the given Faro sink. */
export const createTelemetry = (faro: FaroSink): FlowTelemetry =>
  createFlowTelemetry({
    faroUrl: FARO_URL,
    initializeFaro: (config) => faro.initializeFaro(config),
    randomUUID: () => crypto.randomUUID(),
  });

/**
 * The frontend, wired as src/main.tsx wires it, with the given browser objects; `telemetry` is the one
 * main.tsx shares with landing-page, created here when none is given.
 */
export function createFrontend(parts: {
  network: BrowserNetwork;
  faro: FaroSink;
  live: ScriptedGeminiLive;
  audio: ScriptedAudio;
  telemetry?: FlowTelemetry;
}): CaptureController {
  const telemetry = parts.telemetry ?? createTelemetry(parts.faro);
  const leadClient = createLeadClient({
    fetch: (input, init) => parts.network.fetch(input, init),
    timeoutSignal: (milliseconds) => AbortSignal.timeout(milliseconds),
    now: () => performance.now(),
  });
  return createCaptureController({
    leadClient,
    telemetry,
    createVoiceSession: (ports) =>
      createVoiceSession({
        ...ports,
        flushSync: (render) => flushSync(render),
        fetch: (input, init) => parts.network.fetch(input, init),
        openAudio: (onChunk) => createAudioIo(parts.audio.browser, onChunk),
        connect: (credential, signal, onEvent) =>
          connectLiveChannel({
            credential,
            signal,
            onEvent,
            createClient: (options) => parts.live.createClient(options),
          }),
      }),
  });
}

/** The page the visitor sees, rendered from the controller as src/main.tsx renders CaptureApp. */
export const page = (controller: CaptureController) => renderToStaticMarkup(createElement(CaptureApp, { controller }));

/** The scripted visitor: every action goes through the controller, as the screens' onAction does. */
export function scriptedVisitor(controller: CaptureController) {
  const act = (action: VisitorAction) => controller.act(action);
  const visitor = {
    act,
    type: (field: FieldKey, value: string) => act({ type: 'field-typed', field, value }),
    continue: () => act({ type: 'continue' }),
    choose: (field: FieldKey, code: string) => act({ type: 'option-chosen', field, code }),
    skip: () => act({ type: 'question-skipped' }),
    review: () => act({ type: 'review-requested' }),
    correct: () => act({ type: 'correction-requested' }),
    submit: () => act({ type: 'submit-confirmed' }),
    pressMic: () => act({ type: 'mic-pressed' }),
    decide: (choice: 'accept' | 'keep') => act({ type: 'voice-proposal-decided', choice }),
    async fillContact(brief: Readonly<Record<FieldKey, string>> = BRIEF) {
      await visitor.type('name', brief.name);
      await visitor.type('phone', brief.phone);
      await visitor.type('company', brief.company);
      await visitor.continue();
    },
    async fillEmail(brief: Readonly<Record<FieldKey, string>> = BRIEF) {
      await visitor.type('email', brief.email);
      await visitor.continue();
    },
    async answerQuestions(brief: Readonly<Record<FieldKey, string>> = BRIEF) {
      for (const field of ['projectType', 'budget', 'timeline', 'industry'] as const) {
        if (controller.getState().step !== 'question') return;
        if (brief[field] === '') await visitor.skip();
        else await visitor.choose(field, brief[field]);
      }
    },
    /** From the contact step to the message typed, ready to ask for the review. */
    async captureAll(brief: Readonly<Record<FieldKey, string>> = BRIEF) {
      await visitor.fillContact(brief);
      await visitor.fillEmail(brief);
      await visitor.answerQuestions(brief);
      await visitor.type('message', brief.message);
    },
  };
  return visitor;
}

/** Resolves once the journey state satisfies `predicate`; rejects after `timeoutMs`. */
export function waitForState(
  controller: CaptureController,
  predicate: (state: JourneyState) => boolean,
  timeoutMs = 2000,
): Promise<JourneyState> {
  return new Promise((done, fail) => {
    let unsubscribe = () => undefined as void;
    const timer = setTimeout(() => {
      unsubscribe();
      fail(new Error(`journey state not reached within ${timeoutMs} ms (mode ${controller.getState().mode})`));
    }, timeoutMs);
    const check = () => {
      const state = controller.getState();
      if (!predicate(state)) return false;
      clearTimeout(timer);
      unsubscribe();
      done(state);
      return true;
    };
    if (!check()) unsubscribe = controller.subscribe(() => void check());
  });
}

/** Everything one test's frontend runs with. */
export interface Browser {
  readonly trace: string[];
  readonly network: BrowserNetwork;
  readonly faro: FaroSink;
  readonly live: ScriptedGeminiLive;
  readonly audio: ScriptedAudio;
  readonly controller: CaptureController;
  readonly visitor: ReturnType<typeof scriptedVisitor>;
  /** The page the visitor sees now. */
  page(): string;
  /** Presses the microphone and waits for the voice to be active. */
  startVoice(): Promise<ScriptedSession>;
}

/** The browser objects of one page load, its network handed to `serve`. */
function browserObjects(serve: (path: string, request: Request) => Promise<Response>, faroMode: SinkMode) {
  const trace: string[] = [];
  const network = createBrowserNetwork(serve, trace);
  const faro = createFaroSink();
  faro.mode = faroMode;
  const live = createScriptedGeminiLive(trace);
  const audio = createScriptedAudio(trace);
  return { trace, network, faro, live, audio };
}

/** A fresh page load of the frontend, its network handed to `serve`. */
export function openBrowser(
  serve: (path: string, request: Request) => Promise<Response>,
  options: { faroMode?: SinkMode } = {},
): Browser {
  const objects = browserObjects(serve, options.faroMode ?? 'available');
  return asBrowser(objects, createFrontend(objects));
}

/** The browser around a frontend already wired with `objects`. */
function asBrowser(objects: ReturnType<typeof browserObjects>, controller: CaptureController): Browser {
  const { trace, network, faro, live, audio } = objects;
  const browser: Browser = {
    trace,
    network,
    faro,
    live,
    audio,
    controller,
    visitor: scriptedVisitor(controller),
    page: () => page(controller),
    async startVoice() {
      await browser.visitor.pressMic();
      await waitForState(controller, (state) => state.mode === 'voice-active');
      return live.last();
    },
  };
  return browser;
}

/** The whole product: the frontend's network reaching both functions in process. */
export interface World extends Browser {
  readonly outside: Outside;
}

export function openWorld(backends: Backends, options: { faroMode?: SinkMode } = {}): World {
  const outside = installOutside();
  return { ...openBrowser(serveBackends(backends), options), outside };
}

// ---------------------------------------------------------------------------------------------
// The presentation's browser objects: the video element, the window's scroll and the reduced-motion
// query, and the whole page as src/main.tsx mounts it.
// ---------------------------------------------------------------------------------------------

/** plays: the clip loads and plays; unavailable: it does not load; blocked: the browser refuses autoplay. */
export type VideoScript = 'plays' | 'unavailable' | 'blocked';

/** The scripted <video>: its result for the script waits until the test asks the browser for it. */
export interface ScriptedVideo extends VideoElementLike {
  script: VideoScript;
  /** Every play() and pause() the page asked for, in order. */
  readonly calls: ('play' | 'pause')[];
  /** The browser gives the video's result for its script: the element's events and play()'s promise. */
  result(): void;
  /** A later event of the element, as a browser may fire one after the first result. */
  fire(type: 'playing' | 'error'): void;
}

export function createScriptedVideo(script: VideoScript): ScriptedVideo {
  const listeners = { playing: new Set<() => void>(), error: new Set<() => void>() };
  let pending: { resolve: () => void; reject: (reason: unknown) => void } | null = null;
  const settlePlay = (outcome: 'resolve' | DOMException) => {
    const attempt = pending;
    pending = null;
    if (attempt === null) return;
    if (outcome === 'resolve') attempt.resolve();
    else attempt.reject(outcome);
  };
  const video: ScriptedVideo = {
    script,
    calls: [],
    defaultPlaybackRate: 1,
    playbackRate: 1,
    play() {
      video.calls.push('play');
      return new Promise<void>((resolve, reject) => {
        pending = { resolve, reject };
      });
    },
    pause() {
      video.calls.push('pause');
      // As a browser does: a pause() interrupts a play() that has not started yet.
      settlePlay(new DOMException('The play() request was interrupted by a call to pause().', 'AbortError'));
    },
    addEventListener: (type, listener) => void listeners[type].add(listener),
    removeEventListener: (type, listener) => void listeners[type].delete(listener),
    fire: (type) => listeners[type].forEach((listener) => listener()),
    result() {
      if (video.script === 'unavailable') {
        // The file does not load, whether the video plays or is held paused (preload="auto").
        video.fire('error');
        settlePlay(new DOMException('The element has no supported sources.', 'NotSupportedError'));
      } else if (video.script === 'blocked') {
        settlePlay(new DOMException("play() failed because the user didn't interact first.", 'NotAllowedError'));
      } else if (pending !== null) {
        settlePlay('resolve');
        video.fire('playing');
      }
    },
  };
  return video;
}

/** The window's scroll as page-scroller sees it: a fixed layout, and every move the page made. */
export interface ScriptedWindow {
  readonly port: ScrollPort;
  /** Every scrollTo, in order. */
  readonly moves: { top: number; behavior: 'smooth' | 'instant' }[];
  /** Every section the focus was moved to. */
  readonly focused: SectionId[];
  /** The root element's overflow: 'hidden' while the page is locked. */
  readonly overflow: () => string;
}

/**
 * The layout of the page, in px of a 1000 px window (test data): the panel track is 380 % of the
 * window high, then the inquiry, the advantages, the questions and the footer.
 */
export const LAYOUT: Readonly<Record<SectionId | 'footer', { top: number; height: number }>> = {
  inicio: { top: 0, height: 3800 },
  captura: { top: 3800, height: 1400 },
  ventajas: { top: 5200, height: 900 },
  preguntas: { top: 6100, height: 1100 },
  footer: { top: 7200, height: 400 },
};

export function createScriptedWindow(): ScriptedWindow {
  let scrollY = 0;
  let overflow = '';
  const unsubscribe = () => undefined;
  const scripted: ScriptedWindow = {
    moves: [],
    focused: [],
    overflow: () => overflow,
    port: {
      scrollY: () => scrollY,
      windowHeight: () => 1000,
      rect: (id) => LAYOUT[id],
      scrollTo: (top, behavior) => {
        scrollY = top;
        scripted.moves.push({ top, behavior });
      },
      onWheel: () => unsubscribe,
      onTouch: () => unsubscribe,
      onScroll: () => unsubscribe,
      onClick: () => unsubscribe,
      onHashChange: () => unsubscribe,
      hash: () => '',
      setRootOverflow: (value) => void (overflow = value),
      setScrollRestoration: () => undefined,
      activeElementInInquiry: () => false,
      focusSection: (id) => void scripted.focused.push(id),
      now: () => performance.now(),
      requestFrame: () => 0,
      cancelFrame: () => undefined,
    },
  };
  return scripted;
}

/** The browser's prefers-reduced-motion query; `change` is the visitor changing the preference. */
export interface ScriptedMotion {
  readonly queries: string[];
  matchMedia(query: string): MediaQueryListLike;
  change(reduced: boolean): void;
}

export function createScriptedMotion(reduced: boolean): ScriptedMotion {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const list: MediaQueryListLike = {
    matches: reduced,
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  };
  return {
    queries: [],
    matchMedia(query) {
      this.queries.push(query);
      return list;
    },
    change(matches) {
      list.matches = matches;
      listeners.forEach((listener) => listener({ matches }));
    },
  };
}

/** One page load of the whole page: the inquiry's browser and the presentation around it. */
export interface Landing extends Browser {
  readonly landing: LandingPageController;
  readonly video: ScriptedVideo;
  readonly window: ScriptedWindow;
  readonly motion: ScriptedMotion;
  /** The whole page the visitor sees now, as src/main.tsx renders LandingPage. */
  landingPage(): string;
}

/**
 * A fresh page load of the whole page, wired as src/main.tsx wires it: one flow telemetry shared by
 * capture-app and landing-page, and landing-page created with the capture controller, the page scroller
 * over the scripted window, the scripted reduced-motion query and the clock. BackgroundVideo's mount
 * effect does not run under renderToStaticMarkup, so its body runs here on the scripted <video>: the
 * driver reports to the page's reportVideo, starts with the page's reduced motion, and follows its
 * changes as the effect on `still` does.
 */
export function openLanding(
  serve: (path: string, request: Request) => Promise<Response>,
  options: { faroMode?: SinkMode; reducedMotion?: boolean; video?: VideoScript } = {},
): Landing {
  const objects = browserObjects(serve, options.faroMode ?? 'available');
  const telemetry = createTelemetry(objects.faro);
  const controller = createFrontend({ ...objects, telemetry });
  const scrolling = createScriptedWindow();
  const motion = createScriptedMotion(options.reducedMotion ?? false);
  const landing = createLandingPage({
    capture: controller,
    telemetry,
    scroller: createPageScroller({ port: scrolling.port }),
    matchMedia: (query) => motion.matchMedia(query),
    now: () => Date.now(),
  });
  const landingPage = () => renderToStaticMarkup(createElement(LandingPage, { controller: landing }));
  landingPage();
  const video = createScriptedVideo(options.video ?? 'plays');
  const driver = createVideoDriver({ video, onOutcome: (outcome) => landing.reportVideo(outcome) });
  driver.start(landing.getState().reducedMotion);
  landing.subscribe(() => driver.setStill(landing.getState().reducedMotion));
  return { ...asBrowser(objects, controller), landing, video, window: scrolling, motion, landingPage };
}

// ---------------------------------------------------------------------------------------------
// Checks and measurements.
// ---------------------------------------------------------------------------------------------

/** The events of one flow, in the order the sink received them. */
export const eventsOf = (events: readonly FaroEvent[], flow: string) =>
  events.filter((event) => event.event.startsWith(`tbo.${flow}.`));

/**
 * The share, in %, of the expected events that were emitted: an expected event counts when the event
 * at its position has its name, the requirement, its outcome (when one is expected) and a correlation
 * id, the same as its attempt's start for an end or error.
 */
export function emittedShare(
  actual: readonly { event: string; requirement?: string; correlation_id?: string; outcome?: string }[],
  expected: readonly { event: string; outcome?: string }[],
  requirement: string,
): number {
  let matched = 0;
  let attempt: string | undefined;
  expected.forEach((wanted, index) => {
    const seen = actual[index];
    if (seen === undefined || seen.event !== wanted.event || seen.requirement !== requirement) return;
    if (wanted.outcome !== undefined && seen.outcome !== wanted.outcome) return;
    if (!seen.correlation_id) return;
    if (wanted.event.endsWith('.start')) attempt = seen.correlation_id;
    else if (seen.correlation_id !== attempt) return;
    matched += 1;
  });
  return expected.length === 0 ? 0 : (matched / expected.length) * 100;
}

/**
 * The functional alterations or blocks a failing receiver causes: the scenario runs once with it
 * available and once per failing mode; each run whose observable result differs from the available
 * one, or that does not finish within `boundMs`, counts one.
 */
export async function countAlterations(
  scenario: (mode: SinkMode) => Promise<unknown>,
  modes: readonly SinkMode[] = ['failing', 'pending'],
  boundMs = 5000,
): Promise<number> {
  const baseline = JSON.stringify(await scenario('available'));
  let altered = 0;
  for (const mode of modes) {
    const outcome = await Promise.race([scenario(mode).then((result) => JSON.stringify(result)), delay(boundMs)]);
    if (outcome !== baseline) altered += 1;
  }
  return altered;
}

/** What the visitor and the outside can observe of a journey, for countAlterations. */
export function observable(browser: Browser, outside?: Outside) {
  const state = browser.controller.getState();
  return {
    state,
    calls: browser.network.calls.map((call) => `${call.method} ${call.path} ${call.status ?? '-'}`),
    tracksStopped: browser.audio.tracks.map((track) => track.stopped),
    sessionsClosed: browser.live.sessions.map((session) => session.closed),
    webhookCalls: outside?.webhook.calls.length ?? 0,
  };
}

const MEASUREMENTS_DIR = resolve('reports/integration/measurements');

/**
 * Writes one measured value, in its threshold's unit, to this test file's measurements file
 * (measurements.v1); the suite's `measurements` glob collects every file.
 */
export function recordMeasurement(file: string, requirement: string, value: number, unit: string): void {
  const path = resolve(MEASUREMENTS_DIR, `${file}.json`);
  mkdirSync(dirname(path), { recursive: true });
  let kept: { requirement: string; value: number; unit: string }[] = [];
  try {
    kept = (JSON.parse(readFileSync(path, 'utf8')) as { measurements: typeof kept }).measurements;
  } catch {
    kept = [];
  }
  const measurements = [...kept.filter((entry) => entry.requirement !== requirement), { requirement, value, unit }];
  writeFileSync(path, `${JSON.stringify({ contract: 'measurements.v1', measurements }, null, 2)}\n`);
}
