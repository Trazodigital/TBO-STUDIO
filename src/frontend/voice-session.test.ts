// @unit[voice-session]
// Unit tests of voice-session (docs/design/frontend.md, "Voice session"), written before the code.
// Requirements: start — REQ-0083, REQ-0084, REQ-0085, REQ-0086, REQ-0088, REQ-0089, REQ-0090,
// REQ-0091, REQ-0094, REQ-0117, REQ-0118, REQ-0148, REQ-0151, REQ-0157, REQ-0192;
// context — REQ-0119, REQ-0158; tool calls — REQ-0054, REQ-0095..REQ-0099, REQ-0101, REQ-0132,
// REQ-0152, REQ-0153, REQ-0154, REQ-0162, REQ-0202; failures and close — REQ-0092, REQ-0100,
// REQ-0102, REQ-0103, REQ-0107, REQ-0109, REQ-0112, REQ-0113, REQ-0115, REQ-0142, REQ-0156,
// REQ-0207. ADR-0015 (start bound 15000 ms), D6, D8, D9.
// Interface voice-channel crosses the trust boundary: input-validation (only llenar_campo of the
// current generation is handled, every call validated, nothing after close) and outbound-calls
// (one credential and one connection per activation, bounded start, back to capture on failure).
//
// Assumptions: audio-io, live-channel, the fetch to /api/voice-token and react-dom's flushSync are
// doubles (only what leaves the unit); voice-proposal-resolver, field-validator and field-catalog
// run for real; the state is read through getState and written literally here; the 15000 ms bound
// is a setTimeout on the global timer (faked here), so no real clock is used; dispatch is
// synchronous and voice-closed is dispatched before close() returns; start(g) refuses a generation
// outside 1..2^53-1 without touching the microphone; the voice-tool-call event carries `field`, the
// call's `campo` as received when it is a string (left out otherwise), so capture-app can record the
// preguntas_proyecto error off_catalog of D13 — a field key, never a value.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioIo, MicrophoneResult } from './audio-io';
import type { JourneyEvent, JourneyState } from './journey-reducer';
import type { LiveChannel, LiveEvent } from './live-channel';
import { createVoiceSession } from './voice-session';

const EMPTY = {
  name: '',
  phone: '',
  company: '',
  email: '',
  projectType: '',
  budget: '',
  timeline: '',
  industry: '',
  message: '',
};

function journey(overrides: Partial<JourneyState> = {}): JourneyState {
  return {
    mode: 'voice-starting',
    step: 'contact',
    questionIndex: 0,
    values: EMPTY,
    errors: {},
    manualEdits: [],
    pendingConflict: null,
    voiceGeneration: 1,
    voiceError: null,
    attempt: 0,
    pendingAttempt: null,
    lastOutcome: null,
    ...overrides,
  };
}

function tokenAnswer(status: number, body?: unknown, text?: string): Response {
  const raw = text ?? (body === undefined ? '' : JSON.stringify(body));
  return {
    status,
    ok: status >= 200 && status <= 299,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => JSON.parse(raw) as unknown,
    text: async () => raw,
  } as unknown as Response;
}

/** A fetch that never answers until its signal fires, then rejects as fetch does. */
function hangingFetch(_url: string, init?: RequestInit): Promise<Response> {
  const reason = () => init?.signal?.reason ?? new DOMException('aborted', 'AbortError');
  return new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(reason()));
  });
}

const settle = async () => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};

interface Options {
  mic?: () => Promise<MicrophoneResult>;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  connect?: (credential: string, signal: AbortSignal) => Promise<LiveChannel>;
  state?: JourneyState;
}

function harness(options: Options = {}) {
  const log: string[] = [];
  let state = options.state ?? journey();
  const dispatched: JourneyEvent[] = [];
  const dispatch = vi.fn((event: JourneyEvent) => {
    dispatched.push(event);
    log.push(`dispatch:${event.type}`);
  });
  const flushSync = vi.fn((render: () => void) => {
    log.push('flushSync:begin');
    render();
    log.push('flushSync:end');
  });
  const audio = {
    openMicrophone: vi.fn(options.mic ?? (async () => ({ kind: 'open' }) as MicrophoneResult)),
    play: vi.fn(),
    flush: vi.fn(),
    stop: vi.fn(() => void log.push('audio:stop')),
  };
  let onChunk: ((chunk: string) => void) | undefined;
  const openAudio = vi.fn((callback: (chunk: string) => void) => {
    onChunk = callback;
    return audio as AudioIo;
  });
  const channel = {
    sendAudio: vi.fn(),
    sendContext: vi.fn((text: string) => void log.push(`context:${text.length > 0}`)),
    sendToolResponse: vi.fn((id: string, result: string) => void log.push(`answer:${id}:${result}`)),
    close: vi.fn(() => void log.push('channel:close')),
  };
  let onEvent: ((event: LiveEvent) => void) | undefined;
  let connectSignal: AbortSignal | undefined;
  const connect = vi.fn((credential: string, signal: AbortSignal, callback: (event: LiveEvent) => void) => {
    onEvent = callback;
    connectSignal = signal;
    return options.connect ? options.connect(credential, signal) : Promise.resolve(channel as LiveChannel);
  });
  const fetchDouble = vi.fn(options.fetch ?? (async () => tokenAnswer(200, { token: 'auth_tokens/eph-1' })));
  const session = createVoiceSession({
    getState: () => state,
    dispatch,
    flushSync,
    fetch: fetchDouble as unknown as typeof fetch,
    openAudio,
    connect,
  });
  return {
    session,
    log,
    dispatched,
    dispatch,
    flushSync,
    audio,
    channel,
    connect,
    fetchDouble,
    openAudio,
    emit: (event: LiveEvent) => onEvent?.(event),
    chunk: (value: string) => onChunk?.(value),
    connectSignal: () => connectSignal,
    fetchSignal: () => fetchDouble.mock.calls[0]?.[1]?.signal as AbortSignal | undefined,
    setState: (next: JourneyState) => {
      state = next;
    },
    closes: () => dispatched.filter((event) => event.type === 'voice-closed'),
    ofType: <T extends JourneyEvent['type']>(type: T) => {
      const found = dispatched.filter((event) => event.type === type);
      return found as Extract<JourneyEvent, { type: T }>[];
    },
  };
}

/** Runs the start up to voice-active: setup-complete received, context sent. */
async function activate(h: ReturnType<typeof harness>, generation = 1) {
  void h.session.start(generation);
  await settle();
  h.emit({ kind: 'setup-complete' });
  await settle();
  h.setState(journey({ mode: 'voice-active', voiceGeneration: generation }));
}

const llenar = (id: string, campo: unknown, valor: unknown): LiveEvent => ({
  kind: 'tool-call',
  id,
  name: 'llenar_campo',
  args: { campo, valor },
});

/** The voice-closed event of generation 1 closed by a failure with this code. */
const failure = (code: string) => ({ type: 'voice-closed', generation: 1, cause: 'failure', code });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('voice-session — permission first (REQ-0084, REQ-0085, REQ-0094, REQ-0148, REQ-0192)', () => {
  // @unit[voice-session]
  it('opens the microphone and requests no credential while the permission is pending', async () => {
    const h = harness({ mic: () => new Promise(() => undefined) });
    void h.session.start(1);
    await settle();
    expect([h.audio.openMicrophone.mock.calls.length, h.fetchDouble.mock.calls.length]).toEqual([1, 0]);
  });

  /** D8 (assumed): the permission prompt waits on the visitor and is not bounded. */
  // @unit[voice-session]
  it('does not bound the permission prompt: no failure after 20 s while it is open (D8)', async () => {
    const h = harness({ mic: () => new Promise(() => undefined) });
    void h.session.start(1);
    await settle();
    vi.advanceTimersByTime(20000);
    await settle();
    expect([h.audio.openMicrophone.mock.calls.length, h.closes()]).toEqual([1, []]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('fails with mic_denied when permission is denied, and never requests the credential (REQ-0084, REQ-0085 error, REQ-0157 error)', async () => {
    const h = harness({ mic: async () => ({ kind: 'denied' }) });
    await h.session.start(1);
    await settle();
    expect([h.fetchDouble.mock.calls.length, h.closes()]).toEqual([0, [failure('mic_denied')]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('fails with mic_unavailable when there is no microphone, before any credential (REQ-0094 error)', async () => {
    const h = harness({ mic: async () => ({ kind: 'unavailable' }) });
    await h.session.start(1);
    await settle();
    expect([h.fetchDouble.mock.calls.length, h.closes()]).toEqual([0, [failure('mic_unavailable')]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('after permission, makes one POST to /api/voice-token with no body and a signal (REQ-0085 happy)', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    const [url, init] = h.fetchDouble.mock.calls[0] ?? [];
    const sent = [url, init?.method, init?.body ?? null, init?.signal instanceof AbortSignal];
    expect([h.fetchDouble.mock.calls.length, ...sent]).toEqual([1, '/api/voice-token', 'POST', null, true]);
  });
});

describe('voice-session — the credential answer (REQ-0086, REQ-0094, credential http status 100..599)', () => {
  // @unit[voice-session] @security[outbound-calls]
  it('connects once with the token of a 200 answer and the start signal (REQ-0088 happy, REQ-0151 happy)', async () => {
    const h = harness();
    void h.session.start(1);
    await settle();
    const credential = h.connect.mock.calls[0]?.[0];
    const seen = [h.connect.mock.calls.length, credential, h.connectSignal() instanceof AbortSignal];
    expect(seen).toEqual([1, 'auth_tokens/eph-1', true]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it.each([
    [503, 'voice_unavailable'],
    [503, 'provider_busy'],
    [504, 'provider_timeout'],
    [502, 'provider_error'],
    [500, 'internal_error'],
  ])(
    'fails a %i %s of token-issuer with that code, and never connects (REQ-0094 happy, REQ-0086 error)',
    async (status, code) => {
      const h = harness({ fetch: async () => tokenAnswer(status, { error: code }) });
      await h.session.start(1);
      await settle();
      expect([h.connect.mock.calls.length, h.closes()]).toEqual([0, [failure(code)]]);
    },
  );

  /** ADR-0004: the WAF's 429 is not token-issuer's answer; it is rate_limited, never a session count. */
  // @unit[voice-session] @security[outbound-calls]
  it('fails the WAF 429 as rate_limited (REQ-0086 error)', async () => {
    const h = harness({ fetch: async () => tokenAnswer(429, undefined, 'Too Many Requests') });
    await h.session.start(1);
    await settle();
    expect([h.connect.mock.calls.length, h.closes()]).toEqual([0, [failure('rate_limited')]]);
  });

  // @unit[voice-session] @security[input-validation]
  it.each([
    ['200 with a blank token', 200, { token: '   ' }, undefined],
    ['200 without token', 200, { name: 'auth_tokens/x' }, undefined],
    ['200 with a non-string token', 200, { token: 42 }, undefined],
    ['200 that is not JSON', 200, undefined, '<html>'],
    ['405 method_not_allowed', 405, { error: 'method_not_allowed' }, undefined],
    ['413 body_not_allowed', 413, { error: 'body_not_allowed' }, undefined],
    ['404', 404, { error: 'not_found' }, undefined],
    ['503 with an unknown code', 503, { error: 'something_else' }, undefined],
    ['502 with an unknown code', 502, { error: 'voice_unavailable_x' }, undefined],
  ])('fails a %s as http_error, never guessed as another case', async (_label, status, body, text) => {
    const h = harness({ fetch: async () => tokenAnswer(status, body, text) });
    await h.session.start(1);
    await settle();
    expect([h.connect.mock.calls.length, h.closes()]).toEqual([0, [failure('http_error')]]);
  });

  // @unit[voice-session] @security[input-validation]
  it.each([100, 599, 99, 600])(
    'fails a status of %i with no token as http_error (range limits and just outside)',
    async (status) => {
      const h = harness({ fetch: async () => tokenAnswer(status, {}) });
      await h.session.start(1);
      await settle();
      expect([h.connect.mock.calls.length, h.closes()]).toEqual([0, [failure('http_error')]]);
    },
  );

  // @unit[voice-session] @security[outbound-calls]
  it('fails a rejected fetch as network, and never connects (REQ-0094)', async () => {
    const h = harness({ fetch: async () => Promise.reject(new TypeError('Failed to fetch')) });
    await h.session.start(1);
    await settle();
    expect([h.connect.mock.calls.length, h.closes()]).toEqual([0, [failure('network')]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('requests a new credential on every activation and connects with the new one (REQ-0118, REQ-0157 happy)', async () => {
    let count = 0;
    const fetchNext = async () => tokenAnswer(200, { token: `auth_tokens/eph-${++count}` });
    const first = harness({ fetch: fetchNext });
    await activate(first);
    first.session.close('visitor');
    const second = harness({ fetch: fetchNext, state: journey({ voiceGeneration: 2 }) });
    void second.session.start(2);
    await settle();
    const fetches = [first.fetchDouble.mock.calls.length, second.fetchDouble.mock.calls.length];
    expect([...fetches, second.connect.mock.calls[0]?.[0]]).toEqual([1, 1, 'auth_tokens/eph-2']);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('does not reuse the previous credential when the new request fails (REQ-0118 error)', async () => {
    const failing = async () => tokenAnswer(502, { error: 'provider_error' });
    const h = harness({ fetch: failing, state: journey({ voiceGeneration: 2 }) });
    await h.session.start(2);
    await settle();
    expect([h.connect.mock.calls.length, h.closes()[0]?.code]).toEqual([0, 'provider_error']);
  });
});

describe('voice-session — the start bound (ADR-0015, start wait 0..15000 ms)', () => {
  // @unit[voice-session] @security[outbound-calls]
  it('is still waiting at 14999 ms after permission: no failure yet', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    vi.advanceTimersByTime(14999);
    await settle();
    expect([h.fetchDouble.mock.calls.length, h.closes()]).toEqual([1, []]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('fails with start_timeout at 15000 ms, aborting the credential request (just outside the bound)', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    vi.advanceTimersByTime(15000);
    await settle();
    expect([h.fetchSignal()?.aborted, h.closes()]).toEqual([true, [failure('start_timeout')]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('covers the connection too: a handshake still pending at 15000 ms fails with start_timeout', async () => {
    const h = harness({ connect: () => new Promise(() => undefined) });
    void h.session.start(1);
    await settle();
    vi.advanceTimersByTime(15000);
    await settle();
    expect([h.connectSignal()?.aborted, h.closes()[0]?.code]).toEqual([true, 'start_timeout']);
  });

  // @unit[voice-session]
  it('releases the microphone on a start_timeout (REQ-0091 happy)', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    vi.advanceTimersByTime(15000);
    await settle();
    expect([h.audio.stop.mock.calls.length > 0, h.closes().length]).toEqual([true, 1]);
  });

  // @unit[voice-session]
  it('clears the bound once the context is sent: an immediate start (0 ms) never times out later', async () => {
    const h = harness();
    await activate(h);
    vi.advanceTimersByTime(60000);
    await settle();
    expect([h.ofType('voice-ready').length, h.closes()]).toEqual([1, []]);
  });
});

describe('voice-session — one connection, no retry (REQ-0088, REQ-0091, REQ-0103, REQ-0112, REQ-0151)', () => {
  // @unit[voice-session] @security[outbound-calls]
  it('fails a failed handshake as connect_failed, with one credential and one connection only', async () => {
    const h = harness({ connect: async () => Promise.reject(new Error('handshake failed')) });
    await h.session.start(1);
    await settle();
    vi.advanceTimersByTime(60000);
    await settle();
    const attempts = [h.fetchDouble.mock.calls.length, h.connect.mock.calls.length];
    expect([...attempts, h.closes()]).toEqual([1, 1, [failure('connect_failed')]]);
  });

  // @unit[voice-session]
  it('releases the microphone after a failed handshake (REQ-0091 happy)', async () => {
    const h = harness({ connect: async () => Promise.reject(new Error('handshake failed')) });
    await h.session.start(1);
    await settle();
    expect([h.audio.stop.mock.calls.length > 0, h.closes().length]).toEqual([true, 1]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('fails a channel closed before setup-complete as connect_failed, like a failed handshake', async () => {
    const h = harness();
    void h.session.start(1);
    await settle();
    h.emit({ kind: 'closed' });
    await settle();
    const seen = [h.closes()[0]?.code, h.ofType('voice-ready').length, h.audio.stop.mock.calls.length > 0];
    expect(seen).toEqual(['connect_failed', 0, true]);
  });
});

describe('voice-session — setup and context (REQ-0089, REQ-0090, REQ-0119, REQ-0158, D9)', () => {
  // @unit[voice-session] @security[outbound-calls]
  it('sends the context of the filled fields, key and value (code for a catalog), on setup-complete', async () => {
    const h = harness({ state: journey({ values: { ...EMPTY, name: 'Ana', projectType: 'landing' } }) });
    void h.session.start(1);
    await settle();
    h.emit({ kind: 'setup-complete' });
    await settle();
    const text = String(h.channel.sendContext.mock.calls[0]?.[0] ?? '');
    const named = ['name', 'Ana', 'projectType', 'landing'].every((part) => text.includes(part));
    expect([h.channel.sendContext.mock.calls.length, named]).toEqual([1, true]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('leaves the empty fields out of the context', async () => {
    const h = harness({ state: journey({ values: { ...EMPTY, name: 'Ana' } }) });
    void h.session.start(1);
    await settle();
    h.emit({ kind: 'setup-complete' });
    await settle();
    const text = String(h.channel.sendContext.mock.calls[0]?.[0] ?? '');
    expect([text.includes('Ana'), /company|budget|industry/.test(text)]).toEqual([true, false]);
  });

  // @unit[voice-session]
  it('dispatches voice-ready only after the context is sent (REQ-0089 happy, REQ-0090 happy)', async () => {
    const h = harness();
    void h.session.start(1);
    await settle();
    h.emit({ kind: 'setup-complete' });
    await settle();
    const order = h.log.filter((entry) => entry.startsWith('context') || entry === 'dispatch:voice-ready');
    expect(order).toEqual(['context:true', 'dispatch:voice-ready']);
  });

  // @unit[voice-session]
  it('is not ready before setup-complete: no voice-ready, no context (REQ-0089 error, REQ-0090 error)', async () => {
    const h = harness();
    void h.session.start(1);
    await settle();
    const contexts = h.channel.sendContext.mock.calls.length;
    expect([h.connect.mock.calls.length, h.ofType('voice-ready'), contexts]).toEqual([1, [], 0]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('lets the microphone chunks flow only once the session is ready', async () => {
    const h = harness();
    void h.session.start(1);
    await settle();
    h.chunk('EARLY');
    h.emit({ kind: 'setup-complete' });
    await settle();
    h.chunk('LATE');
    expect(h.channel.sendAudio.mock.calls).toEqual([['LATE']]);
  });

  // @unit[voice-session]
  it('carries its generation in voice-ready', async () => {
    const h = harness();
    await activate(h);
    expect(h.ofType('voice-ready')).toEqual([{ type: 'voice-ready', generation: 1 }]);
  });

  // @unit[voice-session]
  it('runs a start at the top of the generation range, 2^53 - 1', async () => {
    const top = Number.MAX_SAFE_INTEGER;
    const h = harness({ state: journey({ voiceGeneration: top }) });
    await activate(h, top);
    expect(h.ofType('voice-ready')).toEqual([{ type: 'voice-ready', generation: top }]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it.each([0, -1, 1.5])(
    'refuses to start the generation %d, outside 1..2^53-1, without opening the microphone',
    async (generation) => {
      const h = harness();
      await h.session.start(generation);
      await settle();
      const opened = h.audio.openMicrophone.mock.calls.length + h.openAudio.mock.calls.length;
      expect([opened, h.fetchDouble.mock.calls.length, typeof h.session.start]).toEqual([0, 0, 'function']);
    },
  );
});

describe('voice-session — tool calls (REQ-0095..REQ-0099, REQ-0132, REQ-0154, REQ-0202)', () => {
  // @unit[voice-session] @security[input-validation]
  it('ignores a call to any tool other than llenar_campo: no answer, no change (threat voice-channel E)', async () => {
    const h = harness();
    await activate(h);
    const before = h.dispatched.length;
    h.emit({ kind: 'tool-call', id: 'fc-1', name: 'enviar_solicitud', args: {} });
    await settle();
    const added = h.dispatched.length - before;
    expect([h.ofType('voice-ready').length, h.channel.sendToolResponse.mock.calls, added]).toEqual([1, [], 0]);
  });

  // @unit[voice-session] @security[input-validation]
  it('applies a valid value, trimmed, rendered through flushSync before ok is sent (REQ-0097, REQ-0153 happy)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-1', 'name', '  Ana  '));
    await settle();
    const steps = ['flushSync:begin', 'dispatch:voice-value-applied', 'flushSync:end', 'answer:fc-1:ok'];
    const order = h.log.filter((entry) => steps.includes(entry));
    expect([order, h.ofType('voice-value-applied')[0]?.value]).toEqual([steps, 'Ana']);
  });

  // @unit[voice-session] @security[input-validation]
  it('answers each call exactly once, with its id (REQ-0096 happy, REQ-0132, REQ-0154 happy)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-1', 'company', 'Acme'));
    h.emit(llenar('fc-2', 'phone', '5512'));
    await settle();
    expect(h.channel.sendToolResponse.mock.calls).toEqual([
      ['fc-1', 'ok'],
      ['fc-2', 'ok'],
    ]);
  });

  // @unit[voice-session] @security[input-validation]
  it.each([
    ['an empty name', 'name', '   '],
    ['an invalid email', 'email', 'usuario@localhost'],
    ['an off-catalog code', 'projectType', 'crypto'],
    ['a value that is not a string', 'name', 42],
  ])(
    'answers error at once for %s and applies nothing (REQ-0054, REQ-0095, REQ-0099, REQ-0162 error)',
    async (_label, campo, valor) => {
      const h = harness();
      await activate(h);
      h.emit(llenar('fc-3', campo, valor));
      await settle();
      const changes = [h.ofType('voice-value-applied'), h.ofType('voice-confirm-requested')];
      expect([h.channel.sendToolResponse.mock.calls, ...changes]).toEqual([[['fc-3', 'error']], [], []]);
    },
  );

  // @unit[voice-session] @security[input-validation]
  it('answers error for an unknown field and applies nothing (REQ-0099 happy)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-4', 'password', 'x'));
    await settle();
    const answers = h.channel.sendToolResponse.mock.calls;
    expect([answers, h.ofType('voice-value-applied')]).toEqual([[['fc-4', 'error']], []]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('never sends the value in an answer: only the id and the result', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-5', 'company', 'CANARY-COMPANY'));
    await settle();
    const text = JSON.stringify(h.channel.sendToolResponse.mock.calls);
    expect([h.channel.sendToolResponse.mock.calls.length, text.includes('CANARY')]).toEqual([1, false]);
  });

  // @unit[voice-session]
  it('reports each call, with its field, and its resolution as voice events for telemetry (D13)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-6', 'company', 'Acme'));
    await settle();
    const received = { type: 'voice-tool-call', generation: 1, callId: 'fc-6', field: 'company' };
    const answered = { type: 'voice-tool-answered', generation: 1, callId: 'fc-6', result: 'ok' };
    expect([h.ofType('voice-tool-call'), h.ofType('voice-tool-answered')]).toEqual([[received], [answered]]);
  });

  // @unit[voice-session]
  it('reports the reason of an error answer as a voice event (unknown_field)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-7', 'password', 'x'));
    await settle();
    const answered = {
      type: 'voice-tool-answered',
      generation: 1,
      callId: 'fc-7',
      result: 'error',
      reason: 'unknown_field',
    };
    expect(h.ofType('voice-tool-answered')).toEqual([answered]);
  });

  /** D13: capture-app needs the call's field to record preguntas_proyecto error off_catalog. */
  // @unit[voice-session]
  it('reports the field of an off-catalog call, then its error answer invalid_value (D13, REQ-0172 edge)', async () => {
    const h = harness();
    await activate(h);
    h.emit(llenar('fc-8', 'projectType', 'crypto'));
    await settle();
    const received = { type: 'voice-tool-call', generation: 1, callId: 'fc-8', field: 'projectType' };
    const answered = {
      type: 'voice-tool-answered',
      generation: 1,
      callId: 'fc-8',
      result: 'error',
      reason: 'invalid_value',
    };
    expect([h.ofType('voice-tool-call'), h.ofType('voice-tool-answered')]).toEqual([[received], [answered]]);
  });
});

describe('voice-session — confirmation of a manual edit (REQ-0098, REQ-0101, REQ-0152, D6)', () => {
  /** The state with company manually edited to "Mía", in the given mode. */
  function edited(mode: JourneyState['mode'] = 'voice-active'): JourneyState {
    return journey({ mode, values: { ...EMPTY, company: 'Mía' }, manualEdits: ['company'] });
  }

  async function withConflict() {
    const h = harness({ state: edited('voice-starting') });
    await activate(h);
    h.setState(edited());
    h.emit(llenar('fc-1', 'company', 'Otra'));
    await settle();
    return h;
  }

  // @unit[voice-session]
  it('asks the visitor and answers nothing yet', async () => {
    const h = await withConflict();
    const asked = {
      type: 'voice-confirm-requested',
      generation: 1,
      callId: 'fc-1',
      field: 'company',
      value: 'Otra',
    };
    expect([h.ofType('voice-confirm-requested'), h.channel.sendToolResponse.mock.calls]).toEqual([[asked], []]);
  });

  // @unit[voice-session]
  it('on accept, applies and renders the value, then answers ok with the pending call id (REQ-0098 happy, REQ-0101 happy)', async () => {
    const h = await withConflict();
    h.session.decide('accept');
    await settle();
    const steps = ['dispatch:voice-value-applied', 'flushSync:end', 'answer:fc-1:ok'];
    const order = h.log.filter((entry) => steps.includes(entry));
    expect([order, h.ofType('voice-value-applied')[0]?.value]).toEqual([steps, 'Otra']);
  });

  // @unit[voice-session]
  it('on keep, leaves the manual value and answers rejected only (REQ-0098 error, REQ-0152 happy, REQ-0096 error)', async () => {
    const h = await withConflict();
    h.session.decide('keep');
    await settle();
    const answers = h.channel.sendToolResponse.mock.calls;
    expect([h.ofType('voice-value-applied'), answers]).toEqual([[], [['fc-1', 'rejected']]]);
  });

  // @unit[voice-session]
  it('does not apply an acceptance once the review has begun (REQ-0101 error)', async () => {
    const h = await withConflict();
    h.setState(edited('review'));
    h.session.decide('accept');
    await settle();
    expect([h.ofType('voice-confirm-requested').length, h.ofType('voice-value-applied')]).toEqual([1, []]);
  });

  /** D6 (assumed): a new confirmation while one is pending answers the older call rejected. */
  // @unit[voice-session]
  it('answers the older call rejected when a new confirmation arrives, and keeps the new one pending (D6)', async () => {
    const h = await withConflict();
    const values = { ...EMPTY, company: 'Mía', phone: '5512' };
    h.setState(journey({ mode: 'voice-active', values, manualEdits: ['company', 'phone'] }));
    h.emit(llenar('fc-2', 'phone', '5599'));
    await settle();
    h.session.decide('accept');
    await settle();
    expect(h.channel.sendToolResponse.mock.calls).toEqual([
      ['fc-1', 'rejected'],
      ['fc-2', 'ok'],
    ]);
  });

  // @unit[voice-session]
  it('cancels a pending confirmation without an answer when the channel fails (REQ-0092 happy, REQ-0102)', async () => {
    const h = await withConflict();
    h.emit({ kind: 'error' });
    await settle();
    const cancelled = { type: 'voice-tool-cancelled', generation: 1, callId: 'fc-1' };
    const seen = [h.channel.sendToolResponse.mock.calls, h.ofType('voice-tool-cancelled'), h.closes()[0]?.code];
    expect(seen).toEqual([[], [cancelled], 'channel_error']);
  });

  // @unit[voice-session]
  it('cancels a pending confirmation without an answer on a close by the visitor, and a later decision changes nothing (REQ-0107, REQ-0152 error)', async () => {
    const h = await withConflict();
    h.session.close('visitor');
    h.session.decide('accept');
    await settle();
    const cancelled = h.ofType('voice-tool-cancelled').length;
    const answers = h.channel.sendToolResponse.mock.calls;
    expect([cancelled, h.ofType('voice-value-applied'), answers]).toEqual([1, [], []]);
  });
});

describe('voice-session — audio (REQ-0156)', () => {
  // @unit[voice-session]
  it("plays Gemini's audio and drops the queue on interrupted", async () => {
    const h = harness();
    await activate(h);
    h.emit({ kind: 'audio', data: 'PCM24' });
    h.emit({ kind: 'interrupted' });
    expect([h.audio.play.mock.calls, h.audio.flush.mock.calls.length]).toEqual([[['PCM24']], 1]);
  });
});

describe('voice-session — channel failure and GoAway (REQ-0102, REQ-0103, REQ-0112, REQ-0151)', () => {
  // @unit[voice-session] @security[outbound-calls]
  it('closes with failure channel_error on an error in voice-active, after releasing everything', async () => {
    const h = harness();
    await activate(h);
    h.emit({ kind: 'error' });
    await settle();
    const released = h.log.indexOf('audio:stop') >= 0 && h.log.indexOf('channel:close') >= 0;
    const lastRelease = Math.max(h.log.indexOf('audio:stop'), h.log.indexOf('channel:close'));
    const beforeClosed = lastRelease < h.log.indexOf('dispatch:voice-closed');
    expect([released, beforeClosed, h.closes()]).toEqual([true, true, [failure('channel_error')]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('treats a close nobody asked for in voice-active as channel_error', async () => {
    const h = harness();
    await activate(h);
    h.emit({ kind: 'closed' });
    await settle();
    expect(h.closes()).toEqual([failure('channel_error')]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('closes with cause go_away on a GoAway and never reconnects (REQ-0103, REQ-0112)', async () => {
    const h = harness();
    await activate(h);
    h.emit({ kind: 'go-away' });
    await settle();
    vi.advanceTimersByTime(60000);
    await settle();
    const goAway = { type: 'voice-closed', generation: 1, cause: 'go_away' };
    expect([h.closes(), h.fetchDouble.mock.calls.length, h.connect.mock.calls.length]).toEqual([[goAway], 1, 1]);
  });
});

describe('voice-session — close (REQ-0091, REQ-0109, REQ-0142, REQ-0156, REQ-0207)', () => {
  // @unit[voice-session]
  it('on the visitor’s close, stops the audio and the socket, then hands voice-closed (REQ-0109 happy)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    const released = [h.log.includes('audio:stop'), h.log.includes('channel:close')];
    const lastRelease = Math.max(h.log.indexOf('audio:stop'), h.log.indexOf('channel:close'));
    const beforeClosed = lastRelease < h.log.indexOf('dispatch:voice-closed');
    const closed = { type: 'voice-closed', generation: 1, cause: 'visitor' };
    expect([...released, beforeClosed, h.closes()]).toEqual([true, true, true, [closed]]);
  });

  // @unit[voice-session]
  it('dispatches voice-closed before close() returns, so the review can follow at once (REQ-0207)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('review');
    expect(h.closes()).toEqual([{ type: 'voice-closed', generation: 1, cause: 'review' }]);
  });

  // @unit[voice-session]
  it('reports the close beginning before it ends (voz_cierre start)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    const closing = h.log.indexOf('dispatch:voice-closing');
    expect([closing >= 0, closing < h.log.indexOf('dispatch:voice-closed')]).toEqual([true, true]);
  });

  // @unit[voice-session]
  it('is idempotent: a second close hands no second voice-closed', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    h.session.close('review');
    expect(h.closes()).toEqual([{ type: 'voice-closed', generation: 1, cause: 'visitor' }]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('on a review during the credential request, aborts it, releases the microphone and never connects (REQ-0207 error, REQ-0142)', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    h.session.close('review');
    await settle();
    const released = [h.fetchSignal()?.aborted, h.audio.stop.mock.calls.length > 0];
    const closed = { type: 'voice-closed', generation: 1, cause: 'review' };
    expect([...released, h.connect.mock.calls.length, h.closes()]).toEqual([true, true, 0, [closed]]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('closes a socket that opens after the close, and sends it no context (REQ-0207 error, REQ-0091 error)', async () => {
    let open: (channel: LiveChannel) => void = () => undefined;
    const h = harness({ connect: () => new Promise<LiveChannel>((resolve) => (open = resolve)) });
    void h.session.start(1);
    await settle();
    h.session.close('review');
    open(h.channel as unknown as LiveChannel);
    await settle();
    const channel = [h.channel.close.mock.calls.length, h.channel.sendContext.mock.calls.length];
    expect([...channel, h.closes().length]).toEqual([1, 0, 1]);
  });

  // @unit[voice-session]
  it('releases the microphone even when no socket exists yet (REQ-0109 error)', async () => {
    const h = harness({ fetch: hangingFetch });
    void h.session.start(1);
    await settle();
    h.session.close('visitor');
    const stops = [h.audio.stop.mock.calls.length, h.channel.close.mock.calls.length];
    expect([...stops, h.closes().length]).toEqual([1, 0, 1]);
  });

  // @unit[voice-session] @security[input-validation]
  it('after close, a late llenar_campo finds no handler: no answer, no change (REQ-0054 edge, REQ-0100, REQ-0115, REQ-0154 error)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    const before = h.dispatched.length;
    h.emit(llenar('fc-9', 'name', 'Tarde'));
    await settle();
    const added = h.dispatched.length - before;
    expect([h.closes().length, h.channel.sendToolResponse.mock.calls, added]).toEqual([1, [], 0]);
  });

  // @unit[voice-session]
  it('after close, late audio is dropped without playing it (REQ-0115 happy, REQ-0156 error)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    h.emit({ kind: 'audio', data: 'LATE' });
    expect([h.closes().length, h.audio.play.mock.calls]).toEqual([1, []]);
  });

  // @unit[voice-session] @security[outbound-calls]
  it('never reconnects after a close, even long after (REQ-0103, REQ-0112 error)', async () => {
    const h = harness();
    await activate(h);
    h.session.close('visitor');
    vi.advanceTimersByTime(600000);
    await settle();
    expect([h.closes().length, h.fetchDouble.mock.calls.length, h.connect.mock.calls.length]).toEqual([1, 1, 1]);
  });
});
