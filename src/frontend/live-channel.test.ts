// @unit[live-channel]
// Unit tests of live-channel (docs/design/frontend.md), written before the code.
// Requirements: REQ-0088, REQ-0151 (one direct WSS connection, no retry), REQ-0090 (no system
// instruction and no tools from the browser: both are locked in the credential), REQ-0103 (no
// sessionResumption; a GoAway is reported, not handled), REQ-0119, REQ-0158 (the context goes as
// conversation content), REQ-0132, REQ-0154 (the answer carries the call's id, never the value).
// D9, D10, ADR-0002. Interface voice-channel crosses the trust boundary: templates input-validation
// (what Gemini sends is translated, never trusted) and outbound-calls (what leaves).
//
// Assumptions: the GoogleGenAI client is created through an injected factory (new GoogleGenAI in
// production), so the SDK and the socket are doubles; connect rejects when the handshake fails;
// a signal aborted before the session opens closes it as soon as it opens.
import { describe, expect, it, vi } from 'vitest';
import { connectLiveChannel, type LiveCallbacks, type LiveEvent } from './live-channel';

function harness(options: { connect?: () => Promise<unknown> } = {}) {
  const session = {
    sendRealtimeInput: vi.fn(),
    sendClientContent: vi.fn(),
    sendToolResponse: vi.fn(),
    close: vi.fn(),
  };
  let callbacks: LiveCallbacks | undefined;
  const connect = vi.fn(async (params: { callbacks: LiveCallbacks }) => {
    callbacks = params.callbacks;
    if (options.connect) return options.connect();
    callbacks.onopen?.();
    return session;
  });
  const createClient = vi.fn(() => ({ live: { connect } }));
  const events: LiveEvent[] = [];
  const controller = new AbortController();
  const params = {
    credential: 'auth_tokens/eph-1',
    signal: controller.signal,
    onEvent: (event: LiveEvent) => events.push(event),
    createClient: createClient as never,
  };
  const open = () => connectLiveChannel(params);
  const message = (value: unknown) => callbacks?.onmessage(value);
  return { session, connect, createClient, events, controller, open, message, callbacks: () => callbacks };
}

describe('live-channel — connection (REQ-0088, REQ-0090, REQ-0103, D10)', () => {
  // @unit[live-channel] @security[outbound-calls]
  it('creates the client with the ephemeral credential as apiKey and API version v1beta (D10, ADR-0002)', async () => {
    const { open, createClient } = harness();
    await open();
    const clientOptions = { apiKey: 'auth_tokens/eph-1', httpOptions: { apiVersion: 'v1beta' } };
    expect(createClient.mock.calls).toEqual([[clientOptions]]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it('connects once to the model gemini-3.8-live with audio responses', async () => {
    const { open, connect } = harness();
    await open();
    const params = connect.mock.calls[0]?.[0] as { model?: string; config?: Record<string, unknown> } | undefined;
    const seen = [connect.mock.calls.length, params?.model, params?.config?.responseModalities];
    expect(seen).toEqual([1, 'gemini-3.8-live', ['AUDIO']]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it('sends no system instruction, no tools and no sessionResumption from the browser', async () => {
    const { open, connect } = harness();
    await open();
    const params = connect.mock.calls[0]?.[0] as { config?: Record<string, unknown> } | undefined;
    const config: Record<string, unknown> = params?.config ?? {};
    const sent = ['systemInstruction' in config, 'tools' in config, 'sessionResumption' in config];
    expect([connect.mock.calls.length, ...sent]).toEqual([1, false, false, false]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it('rejects when the handshake fails, and makes no second attempt (REQ-0088 error)', async () => {
    const { open, connect } = harness({ connect: async () => Promise.reject(new Error('handshake failed')) });
    const outcome = await open().then(
      () => 'resolved',
      () => 'rejected',
    );
    expect([outcome, connect.mock.calls.length]).toEqual(['rejected', 1]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it('closes a session that opens after its signal was aborted, and rejects', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const { open, session, controller } = harness({ connect: () => new Promise((resolve) => (finish = resolve)) });
    const pending = open().then(
      () => 'resolved',
      () => 'rejected',
    );
    controller.abort();
    finish(session);
    expect([await pending, session.close.mock.calls.length]).toEqual(['rejected', 1]);
  });
});

describe('live-channel — what Gemini sends, translated to events', () => {
  // @unit[live-channel]
  it('reports setupComplete as setup-complete', async () => {
    const { open, message, events } = harness();
    await open();
    message({ setupComplete: {} });
    expect(events).toEqual([{ kind: 'setup-complete' }]);
  });

  // @unit[live-channel]
  it('reports each inline audio part of the model turn as audio with its data', async () => {
    const { open, message, events } = harness();
    await open();
    const part = (data: string) => ({ inlineData: { data, mimeType: 'audio/pcm;rate=24000' } });
    message({ serverContent: { modelTurn: { parts: [part('AAAA'), part('BBBB')] } } });
    expect(events).toEqual([
      { kind: 'audio', data: 'AAAA' },
      { kind: 'audio', data: 'BBBB' },
    ]);
  });

  // @unit[live-channel]
  it('reports interrupted as interrupted', async () => {
    const { open, message, events } = harness();
    await open();
    message({ serverContent: { interrupted: true } });
    expect(events).toEqual([{ kind: 'interrupted' }]);
  });

  // @unit[live-channel] @security[input-validation]
  it('reports each function call of a toolCall as tool-call with its id, name and raw args', async () => {
    const { open, message, events } = harness();
    await open();
    message({
      toolCall: {
        functionCalls: [
          { id: 'fc-1', name: 'llenar_campo', args: { campo: 'name', valor: 'Ana' } },
          { id: 'fc-2', name: 'borrar_todo', args: {} },
        ],
      },
    });
    expect(events).toEqual([
      { kind: 'tool-call', id: 'fc-1', name: 'llenar_campo', args: { campo: 'name', valor: 'Ana' } },
      { kind: 'tool-call', id: 'fc-2', name: 'borrar_todo', args: {} },
    ]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it('reports goAway as go-away and does not reconnect (REQ-0103)', async () => {
    const { open, message, events, connect, createClient } = harness();
    await open();
    message({ goAway: { timeLeft: '10s' } });
    const attempts = [connect.mock.calls.length, createClient.mock.calls.length];
    expect([events, ...attempts]).toEqual([[{ kind: 'go-away' }], 1, 1]);
  });

  // @unit[live-channel]
  it('reports the socket closing as closed and an error as error', async () => {
    const { open, callbacks, events } = harness();
    await open();
    callbacks()?.onerror?.(new Error('socket error'));
    callbacks()?.onclose?.({ code: 1006, reason: '' });
    expect(events).toEqual([{ kind: 'error' }, { kind: 'closed' }]);
  });

  // @unit[live-channel] @security[input-validation]
  it.each([
    ['an empty object', {}],
    ['null', null],
    ['a string', 'hola'],
    ['a toolCall without calls', { toolCall: {} }],
    ['a model turn without parts', { serverContent: { modelTurn: {} } }],
  ])('ignores a malformed message (%s) without an event or a throw', async (_label, value) => {
    const { open, message, events, connect } = harness();
    await open();
    expect([connect.mock.calls.length, message(value), events]).toEqual([1, undefined, []]);
  });
});

describe('live-channel — what the browser sends (outbound-calls)', () => {
  // @unit[live-channel] @security[outbound-calls]
  it('sends microphone audio as realtime input, PCM16 at 16000 Hz', async () => {
    const { open, session } = harness();
    const channel = await open();
    channel.sendAudio('CHUNK');
    const audio = { data: 'CHUNK', mimeType: 'audio/pcm;rate=16000' };
    expect(session.sendRealtimeInput.mock.calls).toEqual([[{ audio }]]);
  });

  /** D9 (assumed): the context goes as client content with turnComplete false, never as an instruction. */
  // @unit[live-channel] @security[outbound-calls]
  it('sends the context as client content with turnComplete false (REQ-0119, D9)', async () => {
    const { open, session } = harness();
    const channel = await open();
    channel.sendContext('name: Ana');
    const params = session.sendClientContent.mock.calls[0]?.[0] as { turnComplete?: boolean } | undefined;
    const carried = JSON.stringify(params).includes('name: Ana');
    expect([session.sendClientContent.mock.calls.length, params?.turnComplete, carried]).toEqual([1, false, true]);
  });

  // @unit[live-channel] @security[outbound-calls]
  it.each(['ok', 'rejected', 'error'] as const)(
    'answers a call with %s, its id and the name llenar_campo, never the value (REQ-0154)',
    async (result) => {
      const { open, session } = harness();
      const channel = await open();
      channel.sendToolResponse('fc-9', result);
      const answer = { id: 'fc-9', name: 'llenar_campo', response: { result } };
      expect(session.sendToolResponse.mock.calls).toEqual([[{ functionResponses: [answer] }]]);
    },
  );

  // @unit[live-channel]
  it('closes the socket on close()', async () => {
    const { open, session } = harness();
    const channel = await open();
    channel.close();
    expect(session.close.mock.calls.length).toBe(1);
  });
});
