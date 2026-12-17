// @unit[lead-log-sink] @sdoc[REQ-0071] @sdoc[REQ-0076] @sdoc[REQ-0178] @sdoc[REQ-0078] @sdoc[REQ-0133] @sdoc[REQ-0204]
// Writes the delivery events as allowlisted structured lines and pushes them to
// Loki after the response, bounded and fail-open (docs/design/lead-submitter.md,
// ADR-0014, D7). Every line is built from the typed shape, never by copying a record.
import { pino, type Logger } from 'pino';
import type { LokiSettings } from './submitter-config.js';

export type LeadLogEvent = 'tbo.envio.start' | 'tbo.envio.end' | 'tbo.envio.error';

export interface LeadLogRecord {
  event: LeadLogEvent;
  correlationId: string;
  /** the outcome code: accepted, or the response's error code */
  outcome?: string;
  status?: number;
  upstreamStatus?: number | null;
  /** ms, range 0..12000 */
  elapsedMs?: number;
}

export interface LeadLogSinkDeps {
  loki: LokiSettings | null;
  destination: { write(line: string): void };
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  now: () => number;
  /** ms before the function deadline, range 0..12000 */
  timeLeftMs: () => number;
  abortAfter: (ms: number) => AbortSignal;
}

export interface LeadLogSink {
  record(record: LeadLogRecord): void;
  /** pushWaitMs: ms, range 0..2000 */
  push(): Promise<{ pushWaitMs: number }>;
}

/** The literal requirement every delivery event names (envio.md). */
const REQUIREMENT = 'REQ-0180';
const COMPONENT = 'lead-submitter';
const STREAM_LABELS = { service: 'tbo-capture', component: COMPONENT };
/** ADR-0014: the push is bounded by min(2000 ms, time left before the deadline). */
const PUSH_BOUND_MS = 2000;
/** D7: maxDuration 12 s. */
const MAX_ELAPSED_MS = 12000;

/** One Loki value: the line's time in nanoseconds since the epoch, and the line. */
type LokiValue = [string, string];

export function createLeadLogSink(deps: LeadLogSinkDeps): LeadLogSink {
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
      if (record.event === 'tbo.envio.error') events.error(line);
      else events.info(line);
    },

    async push() {
      const timeLeftMs = deps.timeLeftMs();
      // A time left of 0, or a deadline already passed, skips the push.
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
        // Fail-open, never retried (REQ-0078): the answer to the visitor is already gone.
        diagnostics.warn({ component: COMPONENT, code: isAbort(error) ? 'loki_timeout' : 'loki_unreachable' });
      }
      return { pushWaitMs: Math.min(PUSH_BOUND_MS, Math.max(0, deps.now() - startedAt)) };
    },
  };
}

function newLogger(deps: LeadLogSinkDeps, write: (line: string) => void): Logger {
  // base: undefined drops pid and hostname; the time is the injected clock's.
  return pino({ base: undefined, timestamp: () => `,"time":${deps.now()}` }, { write });
}

/**
 * The allowlisted fields only (REQ-0076, REQ-0178): never a field of the brief, the payload,
 * the webhook URL or secret, a setting, a header or an upstream body.
 */
function toLine(record: LeadLogRecord): Record<string, string | number> {
  const line: Record<string, string | number> = {
    event: record.event,
    requirement: REQUIREMENT,
    correlation_id: record.correlationId,
    component: COMPONENT,
  };
  if (record.event === 'tbo.envio.start') return line;
  if (typeof record.outcome === 'string') line.outcome = record.outcome;
  if (typeof record.status === 'number') line.status = record.status;
  // REQ-0071: the webhook's status on delivery_failed only, and only when one was observed.
  if (
    record.event === 'tbo.envio.error' &&
    record.outcome === 'delivery_failed' &&
    typeof record.upstreamStatus === 'number'
  ) {
    line.upstream_status = record.upstreamStatus;
  }
  // Assumption (as token-issuer's sink): an elapsed time outside 0..12000 ms is left out, never clamped.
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
