// @unit[token-log-sink] @sdoc[REQ-0198] @sdoc[REQ-0133] @sdoc[REQ-0181] @sdoc[REQ-0087]
// Writes the issuance events as allowlisted structured lines and pushes them
// to Loki after the response, bounded and fail-open (docs/design/token-issuer.md,
// ADR-0011). Every line is built from the typed shape, never by copying a record.

import { pino, type Logger } from 'pino';
import type { LokiSettings } from './issuer-config.js';

export type TokenLogEventName = 'tbo.voz_inicio.start' | 'tbo.voz_inicio.end' | 'tbo.voz_inicio.error';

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

/** The literal requirement every issuance event names (voz-inicio.md). */
const REQUIREMENT = 'REQ-0183';
const COMPONENT = 'token-issuer';
const STREAM_LABELS = { service: 'tbo-capture', component: COMPONENT };
const PUSH_BOUND_MS = 2000;
const MAX_ELAPSED_MS = 10000;

/** One Loki value: the line's time in nanoseconds since the epoch, and the line. */
type LokiValue = [string, string];

export function createTokenLogSink(deps: TokenLogSinkDeps): TokenLogSink {
  const pending: LokiValue[] = [];
  const events = newLogger(deps, (line) => {
    deps.destination.write(line);
    pending.push([`${Math.trunc(deps.now())}000000`, line.trimEnd()]);
  });
  // Push failures go to standard output only, by code, and are never pushed.
  const diagnostics = newLogger(deps, (line) => deps.destination.write(line));

  return {
    record(record) {
      const line = toLine(record);
      if (record.event === 'tbo.voz_inicio.error') events.error(line);
      else events.info(line);
    },

    async push() {
      const timeLeftMs = deps.timeLeftMs();
      if (deps.loki === null || pending.length === 0 || !(timeLeftMs > 0)) return { pushWaitMs: 0 };
      const values = pending.splice(0);
      const startedAt = deps.now();
      try {
        const answer = await deps.fetch(deps.loki.pushUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: basicAuth(deps.loki) },
          body: JSON.stringify({ streams: [{ stream: STREAM_LABELS, values }] }),
          signal: deps.abortAfter(Math.min(PUSH_BOUND_MS, timeLeftMs)),
        });
        if (!answer.ok) diagnostics.warn({ component: COMPONENT, code: `loki_status_${answer.status}` });
        await answer.body?.cancel();
      } catch (error) {
        diagnostics.warn({ component: COMPONENT, code: isAbort(error) ? 'loki_timeout' : 'loki_unreachable' });
      }
      return { pushWaitMs: deps.now() - startedAt };
    },
  };
}

function newLogger(deps: TokenLogSinkDeps, write: (line: string) => void): Logger {
  // base: undefined drops pid and hostname; the time is the injected clock's.
  return pino({ base: undefined, timestamp: () => `,"time":${deps.now()}` }, { write });
}

/** The allowlisted fields only (REQ-0181): never the token, a key, a setting, a header or a body. */
function toLine(record: TokenLogRecord): Record<string, string | number> {
  const line: Record<string, string | number> = {
    event: record.event,
    requirement: REQUIREMENT,
    correlation_id: record.correlationId,
    component: COMPONENT,
  };
  if (record.event === 'tbo.voz_inicio.start') return line;
  if (typeof record.outcome === 'string') line.outcome = record.outcome;
  if (typeof record.status === 'number') line.status = record.status;
  // Assumption: an elapsed time outside 0..10000 ms is left out, never clamped.
  const elapsed = record.elapsedMs;
  if (typeof elapsed === 'number' && elapsed >= 0 && elapsed <= MAX_ELAPSED_MS) line.elapsed_ms = elapsed;
  return line;
}

function basicAuth(loki: LokiSettings): string {
  return `Basic ${Buffer.from(`${loki.user}:${loki.token}`).toString('base64')}`;
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
