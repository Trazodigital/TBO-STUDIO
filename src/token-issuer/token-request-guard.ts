// @unit[token-request-guard]
// Stub generated from docs/design/token-issuer.md, unit token-request-guard.
// Accepts only a POST with an empty body, checking both the Content-Length
// header and the body actually received.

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
  void input;
  return null as never;
}
