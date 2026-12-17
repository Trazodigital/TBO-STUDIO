// Composition root of lead-submitter (architecture composition_root src.api.lead):
// it only creates the concrete adapters and wires them into lead-handler.
// Settings are read once, at cold start; the mode never changes afterwards.

import { getDeadline, waitUntil } from '@vercel/functions';
import { pino } from 'pino';
import { handleLeadRequest } from '../lead-submitter/lead-handler.js';
import { createLeadLogSink } from '../lead-submitter/lead-log-sink.js';
import { createLeadWebhookClient } from '../lead-submitter/lead-webhook-client.js';
import { readSubmitterConfig } from '../lead-submitter/submitter-config.js';

const config = readSubmitterConfig({
  LEAD_WEBHOOK_URL: process.env.LEAD_WEBHOOK_URL,
  LEAD_WEBHOOK_SECRET: process.env.LEAD_WEBHOOK_SECRET,
  LOKI_PUSH_URL: process.env.LOKI_PUSH_URL,
  LOKI_USER: process.env.LOKI_USER,
  LOKI_TOKEN: process.env.LOKI_TOKEN,
});

/** Assumption (D7): with no deadline known (outside Vercel), the time left is the 12 s maxDuration. */
const MAX_DURATION_MS = 12000;

if (config.mode === 'unconfigured') {
  // Logged once at cold start, by the setting's name only, never its value.
  pino({ base: undefined }).error({ component: 'lead-submitter', code: 'unconfigured', setting: config.reason });
}

const webhookClient = createLeadWebhookClient({
  fetch: (input, init) => fetch(input, init),
  abortAfter: (ms) => AbortSignal.timeout(ms),
  now: Date.now,
});

function timeLeftMs(): number {
  const deadline = getDeadline();
  return deadline === undefined ? MAX_DURATION_MS : deadline.getTime() - Date.now();
}

export default {
  async fetch(request: Request): Promise<Response> {
    const logSink = createLeadLogSink({
      loki: config.loki,
      destination: process.stdout,
      fetch: (input, init) => fetch(input, init),
      now: Date.now,
      timeLeftMs,
      abortAfter: (ms) => AbortSignal.timeout(ms),
    });
    const { response } = await handleLeadRequest(request, {
      config,
      webhookClient,
      logSink,
      waitUntil,
      newCorrelationId: () => crypto.randomUUID(),
      now: Date.now,
    });
    return response;
  },
};
