// @unit[live-channel]
// Stub of live-channel (docs/design/frontend.md): the unit's signature and a default return, nothing else.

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
  readonly live: { connect(params: { model: string; config?: Record<string, unknown>; callbacks: LiveCallbacks }): Promise<LiveSessionLike> };
}

export interface ConnectOptions {
  readonly credential: string;
  readonly signal: AbortSignal;
  readonly onEvent: (event: LiveEvent) => void;
  /** new GoogleGenAI(options) in production. */
  readonly createClient: (options: { apiKey: string; httpOptions: { apiVersion: string } }) => GenAiClientLike;
}

export function connectLiveChannel(_options: ConnectOptions): Promise<LiveChannel> {
  return null as unknown as Promise<LiveChannel>;
}
