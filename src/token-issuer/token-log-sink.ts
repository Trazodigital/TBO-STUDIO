// @unit[token-log-sink]
// Stub generated from docs/design/token-issuer.md, unit token-log-sink.
// Writes the issuance events as allowlisted structured lines and pushes them
// to Loki after the response, bounded and fail-open.

import type { LokiSettings } from './issuer-config';

export type TokenLogEventName =
  | 'tbo.voz_inicio.start'
  | 'tbo.voz_inicio.end'
  | 'tbo.voz_inicio.error';

export interface TokenLogRecord {
  event: TokenLogEventName;
  correlationId: string;
  /** Absent on .start; the response's error code on .error, 'issued' on .end. */
  outcome?: string;
  /** HTTP status, on .end and .error. */
  status?: number;
  /** Milliseconds since the request's start, 0..10000, on .end and .error. */
  elapsedMs?: number;
}

export interface TokenLogSinkDeps {
  /** From issuer-config; null means standard output only. */
  loki: LokiSettings | null;
  /** Where Pino writes each line (standard output in production). */
  destination: { write(line: string): void };
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  /** Milliseconds since the epoch. */
  now: () => number;
  /** Milliseconds left before the function deadline (getDeadline() - now), 0..10000. */
  timeLeftMs: () => number;
  /** A signal that aborts after the given milliseconds. */
  abortAfter: (ms: number) => AbortSignal;
}

export interface PushReport {
  /** Milliseconds, 0..2000. */
  pushWaitMs: number;
}

export interface TokenLogSink {
  record(record: TokenLogRecord): void;
  push(): Promise<PushReport>;
}

export function createTokenLogSink(deps: TokenLogSinkDeps): TokenLogSink {
  void deps;
  return null as never;
}
