// @unit[voice-session] @sdoc[REQ-0083] @sdoc[REQ-0088] @sdoc[REQ-0094] @sdoc[REQ-0096] @sdoc[REQ-0102] @sdoc[REQ-0109]
// Runs one voice activation — permission, one credential, one connection, the context, the tool
// calls and the audio — and closes it releasing every resource it acquired
// (docs/design/frontend.md, "Voice session"; ADR-0015).
import type { AudioIo } from './audio-io';
import { fields } from './field-catalog';
import type { JourneyEvent, JourneyState, VoiceCloseCause, VoiceFailureCode } from './journey-reducer';
import type { LiveChannel, LiveEvent } from './live-channel';
import { resolveVoiceProposal } from './voice-proposal-resolver';

export interface VoiceSessionDeps {
  readonly getState: () => JourneyState;
  readonly dispatch: (event: JourneyEvent) => void;
  /** react-dom flushSync: renders a dispatch before the code goes on. */
  readonly flushSync: (render: () => void) => void;
  readonly fetch: typeof fetch;
  /** audio-io for this activation; its chunks go to onChunk. */
  readonly openAudio: (onChunk: (chunk: string) => void) => AudioIo;
  /** live-channel for this activation. */
  readonly connect: (
    credential: string,
    signal: AbortSignal,
    onEvent: (event: LiveEvent) => void,
  ) => Promise<LiveChannel>;
}

export interface VoiceSession {
  /** Runs the start of generation g, already in voice-starting; generation 1..2^53-1. */
  start(generation: number): Promise<void>;
  /** Closes the session on the visitor's or the review's request; idempotent. */
  close(cause: 'visitor' | 'review'): void;
  /** The visitor's answer to the pending confirmation. */
  decide(choice: 'accept' | 'keep'): void;
}

/** ADR-0015: from permission granted to the context sent (D8: the permission prompt is not bounded). */
const START_BOUND_MS = 15000;
const TOKEN_URL = '/api/voice-token';
const TOOL_NAME = 'llenar_campo';

/** token-issuer's error answers, each with its own status, so none is guessed (token-response). */
const ISSUER_FAILURES: ReadonlyMap<string, number> = new Map([
  ['voice_unavailable', 503],
  ['provider_busy', 503],
  ['provider_timeout', 504],
  ['provider_error', 502],
  ['internal_error', 500],
]);

type Credential = { readonly token: string } | { readonly code: VoiceFailureCode };

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The credential answer, classified case by case; any other status or body is http_error. */
async function classifyCredential(response: Response): Promise<Credential> {
  // ADR-0004: the WAF's 429 is rate_limited, never blamed on a session count (REQ-0086).
  if (response.status === 429) return { code: 'rate_limited' };
  const body = parseJson(await response.text());
  if (response.status === 200) {
    const token = body?.token;
    return typeof token === 'string' && token.trim() !== '' ? { token } : { code: 'http_error' };
  }
  const error = body?.error;
  if (typeof error === 'string' && ISSUER_FAILURES.get(error) === response.status)
    return { code: error as VoiceFailureCode };
  return { code: 'http_error' };
}

/**
 * The context of the captured values, as conversation content (REQ-0119, REQ-0158): the key and
 * the value (a code for a catalog field) of each field already filled, never an instruction.
 */
function contextOf(state: JourneyState): string {
  const filled = fields
    .filter((definition) => state.values[definition.key].trim() !== '')
    .map((definition) => `${definition.key}: ${state.values[definition.key]}`);
  return filled.length === 0
    ? 'Valores ya capturados del brief: ninguno.'
    : `Valores ya capturados del brief:\n${filled.join('\n')}`;
}

const isValidGeneration = (generation: number) => Number.isSafeInteger(generation) && generation >= 1;

export function createVoiceSession(deps: VoiceSessionDeps): VoiceSession {
  let generation = 0;
  let phase: 'idle' | 'starting' | 'active' | 'closed' = 'idle';
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let audio: AudioIo | null = null;
  let channel: LiveChannel | null = null;
  let setupReceived = false;
  let pending: { readonly callId: string; readonly field: string; readonly value: string } | null = null;

  const isClosed = () => phase === 'closed';

  function answer(
    callId: string,
    result: 'ok' | 'rejected' | 'error',
    reason?: 'unknown_field' | 'invalid_value',
  ): void {
    // REQ-0096, REQ-0132, REQ-0154: exactly one answer per call, with its id, on this generation's channel.
    channel?.sendToolResponse(callId, result);
    deps.dispatch(
      reason === undefined
        ? { type: 'voice-tool-answered', generation, callId, result }
        : { type: 'voice-tool-answered', generation, callId, result, reason },
    );
  }

  /** REQ-0097: the value is dispatched and rendered before Gemini hears it was saved. */
  function applyAndAnswer(callId: string, field: string, value: string): void {
    deps.flushSync(() =>
      deps.dispatch({ type: 'voice-value-applied', generation, callId, field: field as never, value }),
    );
    answer(callId, 'ok');
  }

  /**
   * Closes with a cause: idempotent; aborts the start, stops the audio, closes the socket, cancels a
   * pending confirmation, and only then hands voice-closed (REQ-0091, REQ-0109, REQ-0156). Never
   * reconnects (REQ-0103, REQ-0112).
   */
  function closeWith(cause: VoiceCloseCause, code?: VoiceFailureCode): void {
    if (phase === 'idle' || isClosed()) return;
    phase = 'closed';
    deps.dispatch(
      code === undefined
        ? { type: 'voice-closing', generation, cause }
        : { type: 'voice-closing', generation, cause, code },
    );
    if (timer !== null) clearTimeout(timer);
    timer = null;
    controller?.abort();
    audio?.stop();
    channel?.close();
    if (pending !== null) {
      // Its channel is gone: cancelled without an answer (REQ-0092, REQ-0107).
      deps.dispatch({ type: 'voice-tool-cancelled', generation, callId: pending.callId });
      pending = null;
    }
    deps.dispatch(
      code === undefined
        ? { type: 'voice-closed', generation, cause }
        : { type: 'voice-closed', generation, cause, code },
    );
  }

  const fail = (code: VoiceFailureCode) => closeWith('failure', code);

  function becomeReady(): void {
    if (phase !== 'starting' || channel === null || !setupReceived) return;
    // D9: the context waits for the visitor to speak; then voice-ready, and the bound is cleared (REQ-0089).
    channel.sendContext(contextOf(deps.getState()));
    if (timer !== null) clearTimeout(timer);
    timer = null;
    phase = 'active';
    deps.dispatch({ type: 'voice-ready', generation });
  }

  function onToolCall(callId: string, args: unknown): void {
    const { campo, valor } = (typeof args === 'object' && args !== null ? args : {}) as {
      campo?: unknown;
      valor?: unknown;
    };
    // D13: the call's field goes with it, so capture-app can tell an off-catalog value on the active question.
    deps.dispatch(
      typeof campo === 'string'
        ? { type: 'voice-tool-call', generation, callId, field: campo }
        : { type: 'voice-tool-call', generation, callId },
    );
    const decision = resolveVoiceProposal(deps.getState(), { id: callId, campo, valor });
    if (decision.kind === 'error') return answer(callId, 'error', decision.reason);
    if (decision.kind === 'apply') return applyAndAnswer(callId, decision.field, decision.value);
    // D6 (assumed): one confirmation at a time; the older call is answered rejected.
    if (pending !== null) answer(pending.callId, 'rejected');
    pending = { callId, field: decision.field, value: decision.value };
    deps.dispatch({
      type: 'voice-confirm-requested',
      generation,
      callId,
      field: decision.field,
      value: decision.value,
    });
  }

  function onEvent(event: LiveEvent): void {
    if (isClosed()) return; // after close a late message finds no handler (REQ-0100, REQ-0115)
    switch (event.kind) {
      case 'setup-complete':
        setupReceived = true;
        return becomeReady();
      case 'audio':
        return audio?.play(event.data);
      case 'interrupted':
        return audio?.flush();
      case 'tool-call':
        // Only llenar_campo is handled; any other name is ignored (threat voice-channel E).
        if (event.name === TOOL_NAME && channel !== null) onToolCall(event.id, event.args);
        return;
      case 'go-away':
        return closeWith('go_away');
      default:
        // An error, or a close nobody asked for: after the handshake and before setup-complete the
        // start fails like a failed handshake (REQ-0151).
        return fail(phase === 'active' ? 'channel_error' : 'connect_failed');
    }
  }

  async function run(): Promise<void> {
    audio = deps.openAudio((chunk) => {
      if (phase === 'active') channel?.sendAudio(chunk);
    });
    // REQ-0084, REQ-0085: permission first; without it the credential is never requested.
    const microphone = await audio.openMicrophone();
    if (isClosed()) return;
    if (microphone.kind !== 'open') return fail(microphone.kind === 'denied' ? 'mic_denied' : 'mic_unavailable');

    controller = new AbortController();
    const { signal } = controller;
    timer = setTimeout(() => fail('start_timeout'), START_BOUND_MS);

    // REQ-0094, REQ-0118: one fresh credential per activation, an empty POST.
    let credential: Credential;
    try {
      credential = await classifyCredential(await deps.fetch(TOKEN_URL, { method: 'POST', signal }));
    } catch {
      credential = { code: 'network' };
    }
    if (isClosed()) return; // closed, or the bound fired: already reported
    if ('code' in credential) return fail(credential.code);

    // REQ-0088, REQ-0151: one connection, no retry.
    let opened: LiveChannel;
    try {
      opened = await deps.connect(credential.token, signal, onEvent);
    } catch {
      if (!isClosed()) fail('connect_failed');
      return;
    }
    if (isClosed()) {
      opened.close(); // a socket that opens after the close is closed at once, with no context
      return;
    }
    channel = opened;
    becomeReady();
  }

  return {
    async start(next) {
      if (phase !== 'idle' || !isValidGeneration(next)) return;
      generation = next;
      phase = 'starting';
      await run();
    },

    close(cause) {
      closeWith(cause);
    },

    decide(choice) {
      if (phase !== 'active' || pending === null) return;
      const state = deps.getState();
      const voiceOpen = state.mode === 'voice-active' || state.mode === 'voice-starting';
      // REQ-0101: an acceptance applies only while voice is open on this generation.
      if (choice === 'accept' && (!voiceOpen || state.voiceGeneration !== generation)) return;
      const { callId, field, value } = pending;
      pending = null;
      if (choice === 'keep') return answer(callId, 'rejected'); // REQ-0098, REQ-0152
      // The resolver runs again on the current state before the value is applied (REQ-0101).
      const decision = resolveVoiceProposal(state, { id: callId, campo: field, valor: value });
      if (decision.kind === 'error') return answer(callId, 'error', decision.reason);
      applyAndAnswer(callId, decision.field, decision.value);
    },
  };
}
