// @unit[token-request-guard]
// Accepts only a POST with an empty body, checking both the Content-Length
// header and the body actually received (docs/design/token-issuer.md).

export type GuardVerdict = 'accepted' | 'method_not_allowed' | 'body_not_allowed';

export interface GuardInput {
  method: string;
  /** Parsed Content-Length in bytes; null when the header is absent, NaN when it is not a number. */
  declaredBodyLength: number | null;
  body: ReadableStream<Uint8Array> | null;
}

export interface GuardResult {
  verdict: GuardVerdict;
  /** Bytes of the single chunk read, 0..65536. */
  bodyBytesRead: number;
}

export async function guardTokenRequest(input: GuardInput): Promise<GuardResult> {
  if (input.method !== 'POST') return { verdict: 'method_not_allowed', bodyBytesRead: 0 };
  // NaN and negative values are "not exactly 0" and are refused without reading the body.
  if (input.declaredBodyLength !== null && input.declaredBodyLength !== 0) {
    return { verdict: 'body_not_allowed', bodyBytesRead: 0 };
  }
  if (input.body === null) return { verdict: 'accepted', bodyBytesRead: 0 };
  return readFirstChunk(input.body);
}

/** Reads only the first chunk (D1) and cancels the reader at once when it holds a byte. */
async function readFirstChunk(body: ReadableStream<Uint8Array>): Promise<GuardResult> {
  const reader = body.getReader();
  const { done, value } = await reader.read();
  const bytes = done || value === undefined ? 0 : value.byteLength;
  if (bytes === 0) return { verdict: 'accepted', bodyBytesRead: 0 };
  await reader.cancel();
  return { verdict: 'body_not_allowed', bodyBytesRead: bytes };
}
