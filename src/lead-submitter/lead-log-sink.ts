// @unit[lead-log-sink]
// Stub generated from docs/design/lead-submitter.md (unit lead-log-sink):
// the signature from its inputs and outputs and a default return, nothing else.
import type { LokiSettings } from './submitter-config';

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

export function createLeadLogSink(deps: LeadLogSinkDeps): LeadLogSink {
  void deps;
  return null as unknown as LeadLogSink;
}
