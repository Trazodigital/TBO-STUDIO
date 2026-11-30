// @unit[lead-request-guard] @sdoc[REQ-0069] @sdoc[REQ-0195] @sdoc[REQ-0200]
// Accepts only a JSON POST whose body fits the size limit and parses as UTF-8
// JSON, reading no more of the body than the limit allows
// (docs/design/lead-submitter.md, ADR-0004, ADR-0012, D1, D10).

export type GuardRefusal = 'method_not_allowed' | 'unsupported_media_type' | 'body_too_large' | 'malformed_body';

export type GuardVerdict = { kind: 'accepted'; json: unknown } | { kind: GuardRefusal };

export interface GuardInput {
  method: string;
  contentType: string | null;
  /** bytes, range 0..32768 */
  declaredBodyLength: number | null;
  body: ReadableStream<Uint8Array> | null;
}

export interface GuardResult {
  verdict: GuardVerdict;
  /** bytes, range 0..32768 */
  bodyBytesAccepted: number;
}

/** ADR-0012. */
const BODY_LIMIT_BYTES = 32768;

const refused = (kind: GuardRefusal): GuardResult => ({ verdict: { kind }, bodyBytesAccepted: 0 });

export async function guardLeadRequest(input: GuardInput): Promise<GuardResult> {
  if (input.method !== 'POST') return refused('method_not_allowed');
  // ADR-0004: a cross-site <form> or text/plain request needs no preflight; a JSON one does.
  if (mediaType(input.contentType) !== 'application/json') return refused('unsupported_media_type');
  // NaN and negative values are no valid length: refused like a value above the limit, body never read.
  const declared = input.declaredBodyLength;
  if (declared !== null && !(declared >= 0 && declared <= BODY_LIMIT_BYTES)) return refused('body_too_large');
  if (input.body === null) return refused('malformed_body');

  const bytes = await readWithinLimit(input.body);
  if (bytes === null) return refused('body_too_large');
  const json = parseJson(bytes);
  if (json === undefined) return refused('malformed_body');
  return { verdict: { kind: 'accepted', json: json.value }, bodyBytesAccepted: bytes.byteLength };
}

/** The media type without its parameters, lower-cased; null when absent. */
function mediaType(contentType: string | null): string | null {
  if (contentType === null) return null;
  return (contentType.split(';')[0] ?? '').trim().toLowerCase();
}

/**
 * Reads the body chunk by chunk, whatever the header said; the moment the count passes the
 * limit the reader is cancelled and null returned, so at most one chunk past it is read (D1)
 * and nothing past it is kept.
 */
async function readWithinLimit(body: ReadableStream<Uint8Array>): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > BODY_LIMIT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    whole.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return whole;
}

/** Strict UTF-8 then JSON.parse; undefined on an empty body or either failure. */
function parseJson(bytes: Uint8Array): { value: unknown } | undefined {
  if (bytes.byteLength === 0) return undefined;
  try {
    return { value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown };
  } catch {
    return undefined;
  }
}
