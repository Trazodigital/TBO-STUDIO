// @unit[live-channel] @sdoc[REQ-0088] @sdoc[REQ-0090] @sdoc[REQ-0103] @sdoc[REQ-0154]
// Holds one direct WebSocket session with Gemini Live opened with an ephemeral credential and
// translates its messages to and from the session's events (docs/design/frontend.md, live-channel).
// No system instruction and no tools from the browser: both come locked in the credential.
import { Modality } from '@google/genai';

export type LiveEvent =
  | { readonly kind: 'setup-complete' }
  | { readonly kind: 'audio'; readonly data: string }
  | { readonly kind: 'interrupted' }
  | { readonly kind: 'tool-call'; readonly id: string; readonly name: string; readonly args: unknown }
  | { readonly kind: 'go-away' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'error' };

export interface LiveChannel {
  sendAudio(chunk: string): void;
  sendContext(text: string): void;
  sendToolResponse(id: string, result: 'ok' | 'rejected' | 'error'): void;
  close(): void;
}

/** The part of a @google/genai 3.2.0 Live Session the channel uses. */
export interface LiveSessionLike {
  sendRealtimeInput(params: unknown): void;
  sendClientContent(params: unknown): void;
  sendToolResponse(params: unknown): void;
  close(): void;
}

export interface LiveCallbacks {
  onopen?: () => void;
  onmessage: (message: unknown) => void;
  onerror?: (error: unknown) => void;
  onclose?: (event: unknown) => void;
}

/** The part of a GoogleGenAI client the channel uses. */
export interface GenAiClientLike {
  readonly live: {
    connect(params: {
      model: string;
      config?: Record<string, unknown>;
      callbacks: LiveCallbacks;
    }): Promise<LiveSessionLike>;
  };
}

export interface ConnectOptions {
  readonly credential: string;
  readonly signal: AbortSignal;
  readonly onEvent: (event: LiveEvent) => void;
  /** new GoogleGenAI(options) in production. */
  readonly createClient: (options: { apiKey: string; httpOptions: { apiVersion: string } }) => GenAiClientLike;
}

const MODEL = 'gemini-3.8-live';
/** ADR-0002: the wire version stays v1beta (D10, to verify in integration). */
const API_VERSION = 'v1beta';

type Message = Record<string, unknown>;

const asObject = (value: unknown): Message | null =>
  typeof value === 'object' && value !== null ? (value as Message) : null;

/** Translates one server message; anything malformed gives no event (what Gemini sends is never trusted). */
function translate(raw: unknown): LiveEvent[] {
  const message = asObject(raw);
  if (message === null) return [];
  const events: LiveEvent[] = [];
  if (asObject(message.setupComplete)) events.push({ kind: 'setup-complete' });

  const content = asObject(message.serverContent);
  const parts = asObject(content?.modelTurn)?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      const data = asObject(asObject(part)?.inlineData)?.data;
      if (typeof data === 'string') events.push({ kind: 'audio', data });
    }
  }
  if (content?.interrupted === true) events.push({ kind: 'interrupted' });

  const calls = asObject(message.toolCall)?.functionCalls;
  if (Array.isArray(calls)) {
    for (const entry of calls) {
      const call = asObject(entry);
      if (typeof call?.id === 'string' && typeof call.name === 'string')
        events.push({ kind: 'tool-call', id: call.id, name: call.name, args: call.args });
    }
  }
  // REQ-0103: a GoAway is reported, not handled; there is no sessionResumption.
  if (asObject(message.goAway)) events.push({ kind: 'go-away' });
  return events;
}

export async function connectLiveChannel(options: ConnectOptions): Promise<LiveChannel> {
  let closed = false;
  const emit = (event: LiveEvent) => {
    if (!closed) options.onEvent(event);
  };

  const client = options.createClient({ apiKey: options.credential, httpOptions: { apiVersion: API_VERSION } });
  // REQ-0088, REQ-0151: one attempt; a failed handshake rejects, with no retry.
  const session = await client.live.connect({
    model: MODEL,
    config: { responseModalities: [Modality.AUDIO] },
    callbacks: {
      onmessage: (message) => translate(message).forEach(emit),
      onerror: () => emit({ kind: 'error' }),
      onclose: () => emit({ kind: 'closed' }),
    },
  });

  if (options.signal.aborted) {
    // A session that opens after its start was aborted is closed at once.
    closed = true;
    session.close();
    throw new DOMException('The voice start was aborted.', 'AbortError');
  }

  return {
    sendAudio(chunk) {
      if (!closed) session.sendRealtimeInput({ audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' } });
    },
    sendContext(text) {
      // D9 (assumed): conversation content with turnComplete false, never a system instruction (REQ-0119).
      if (!closed) session.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: false });
    },
    sendToolResponse(id, result) {
      // REQ-0132, REQ-0154: the call's id and the result, never the value.
      if (!closed)
        session.sendToolResponse({ functionResponses: [{ id, name: 'llenar_campo', response: { result } }] });
    },
    close() {
      if (closed) return;
      closed = true; // every handler detached: a late message finds no listener
      session.close();
    },
  };
}
