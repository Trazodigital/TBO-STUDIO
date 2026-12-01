// @unit[gemini-token-source]
// Unit tests of gemini-token-source (docs/design/token-issuer.md), written before the code.
// Requirements: REQ-0086, REQ-0124, REQ-0150, REQ-0157, REQ-0193. ADR-0002, ADR-0008, ADR-0010.
// Interface token-source (token-issuer -> gemini-live) crosses the trust boundary:
// templates outbound-calls and stored-data. Gemini is replaced by a fake authTokens port.
import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import { createGeminiTokenSource, geminiClientOptions, type AuthTokenRequest } from './gemini-token-source';
import { buildLiveConnectConstraints } from './voice-session-constraints';

const KEY = 'CANARY-GEMINI-KEY-7f3a';
const NOW = Date.UTC(2026, 10, 29, 12, 0, 0); // 2026-11-29T12:00:00.000Z
const WINDOWS = { sessionStartWindowSeconds: 60, tokenExpirySeconds: 1800 };

/** A fake Gemini token source: a mutable clock and a scripted authTokens.create. */
function fakeGemini(answer: (clock: { t: number }) => Promise<unknown>) {
  const clock = { t: NOW };
  const create = vi.fn((params: AuthTokenRequest) => {
    void params;
    return answer(clock) as Promise<{ name?: string }>;
  });
  const source = createGeminiTokenSource({ authTokens: { create }, now: () => clock.t });
  return { source, create, clock };
}

const issued = (name: unknown) => async () => ({ name });
const throws = (error: unknown) => async () => {
  throw error;
};

describe('gemini-token-source — client options (ADR-0002, ADR-0008)', () => {
  /**
   * The SDK applies the timeout per attempt and retries nothing by default, so the
   * options must carry v1beta, 5000 ms and no retry setting at all.
   */
  // @unit[gemini-token-source] @security[outbound-calls]
  it('builds the client with apiVersion v1beta, a 5000 ms timeout and no retry option', () => {
    expect(geminiClientOptions(KEY)).toEqual({ apiKey: KEY, httpOptions: { apiVersion: 'v1beta', timeout: 5000 } });
  });
});

describe('gemini-token-source — the token request', () => {
  // @unit[gemini-token-source] @security[outbound-calls]
  it('requests a single-use credential, uses: 1 (REQ-0150)', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue(WINDOWS);
    expect(create.mock.calls[0]?.[0].config.uses).toBe(1);
  });

  // @unit[gemini-token-source] @security[outbound-calls]
  it('sends exactly the declared config, nothing more: uses, both times and the constraints', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue(WINDOWS);
    expect(create.mock.calls[0]?.[0]).toEqual({
      config: {
        uses: 1,
        expireTime: '2026-11-29T12:30:00.000Z',
        newSessionExpireTime: '2026-11-29T12:01:00.000Z',
        liveConnectConstraints: buildLiveConnectConstraints(),
      },
    });
  });

  // @unit[gemini-token-source] @security[stored-data]
  it('never puts the API key in the token request', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue(WINDOWS);
    expect([create.mock.calls.length, JSON.stringify(create.mock.calls[0]?.[0]).includes(KEY)]).toEqual([1, false]);
  });

  // @unit[gemini-token-source]
  it('makes exactly one upstream call per issuance, through the injected port (REQ-0193)', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue(WINDOWS);
    expect(create).toHaveBeenCalledTimes(1);
  });

  // @unit[gemini-token-source]
  it('asks for a new credential on every issuance, never reusing an earlier one (REQ-0124, REQ-0157)', async () => {
    let n = 0;
    const { source, create } = fakeGemini(async () => ({ name: `auth_tokens/${++n}` }));
    const first = await source.issue(WINDOWS);
    const second = await source.issue(WINDOWS);
    expect([create.mock.calls.length, first.outcome, second.outcome]).toEqual([
      2,
      { kind: 'issued', token: 'auth_tokens/1' },
      { kind: 'issued', token: 'auth_tokens/2' },
    ]);
  });
});

describe('gemini-token-source — windows (REQ-0086, range 1..86400 s)', () => {
  /** Assumption: ISO 8601 is written as Date.prototype.toISOString() gives it (UTC, milliseconds). */
  // @unit[gemini-token-source]
  it('sets expireTime to now + the configured token expiry, at the minimum 1 s', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue({ sessionStartWindowSeconds: 1, tokenExpirySeconds: 1 });
    expect(create.mock.calls[0]?.[0].config.expireTime).toBe('2026-11-29T12:00:01.000Z');
  });

  // @unit[gemini-token-source]
  it('sets expireTime to now + the configured token expiry, at the maximum 86400 s', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue({ sessionStartWindowSeconds: 60, tokenExpirySeconds: 86400 });
    expect(create.mock.calls[0]?.[0].config.expireTime).toBe('2026-11-30T12:00:00.000Z');
  });

  // @unit[gemini-token-source]
  it('sets newSessionExpireTime to now + the configured session start window, at the minimum 1 s', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue({ sessionStartWindowSeconds: 1, tokenExpirySeconds: 1800 });
    expect(create.mock.calls[0]?.[0].config.newSessionExpireTime).toBe('2026-11-29T12:00:01.000Z');
  });

  // @unit[gemini-token-source]
  it('sets newSessionExpireTime to now + the configured session start window, at the maximum 86400 s', async () => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    await source.issue({ sessionStartWindowSeconds: 86400, tokenExpirySeconds: 86400 });
    expect(create.mock.calls[0]?.[0].config.newSessionExpireTime).toBe('2026-11-30T12:00:00.000Z');
  });

  /**
   * Assumption: a window just outside 1..86400 s (which issuer-config never lets
   * through) is refused by this unit too, as outcome `failed`, without calling Gemini.
   */
  // @unit[gemini-token-source]
  it.each([
    ['session start window 0 s', { sessionStartWindowSeconds: 0, tokenExpirySeconds: 1800 }],
    ['session start window 86401 s', { sessionStartWindowSeconds: 86401, tokenExpirySeconds: 86400 }],
    ['token expiry 0 s', { sessionStartWindowSeconds: 1, tokenExpirySeconds: 0 }],
    ['token expiry 86401 s', { sessionStartWindowSeconds: 60, tokenExpirySeconds: 86401 }],
  ])('refuses a %s as failed without calling Gemini', async (_label, windows) => {
    const { source, create } = fakeGemini(issued('auth_tokens/abc'));
    const result = await source.issue(windows);
    expect([result.outcome, create.mock.calls.length]).toEqual([{ kind: 'failed' }, 0]);
  });
});

describe('gemini-token-source — classification of the answer', () => {
  // @unit[gemini-token-source]
  it('classifies a token with a non-blank name as issued, carrying the name (REQ-0150 happy)', async () => {
    const { source } = fakeGemini(issued('auth_tokens/ephemeral-1'));
    expect((await source.issue(WINDOWS)).outcome).toEqual({ kind: 'issued', token: 'auth_tokens/ephemeral-1' });
  });

  /** ADR-0010, REQ-0086 error: a 429 is `busy`, with no cause assumed (not a session count). */
  // @unit[gemini-token-source] @security[outbound-calls]
  it('classifies an HTTP 429 as busy and nothing else', async () => {
    const { source } = fakeGemini(throws(new ApiError({ message: 'RESOURCE_EXHAUSTED: 3 sessions', status: 429 })));
    expect((await source.issue(WINDOWS)).outcome).toEqual({ kind: 'busy' });
  });

  // @unit[gemini-token-source] @security[outbound-calls]
  it('does not retry after a 429: one call only', async () => {
    const { source, create } = fakeGemini(throws(new ApiError({ message: 'RESOURCE_EXHAUSTED', status: 429 })));
    await source.issue(WINDOWS);
    expect(create).toHaveBeenCalledTimes(1);
  });

  /**
   * Assumption (D4, to verify in integration): the SDK reports its 5000 ms timeout as
   * an error named AbortError, as an aborted fetch does.
   */
  // @unit[gemini-token-source] @security[outbound-calls]
  it('classifies an upstream call aborted at 5000 ms as timeout', async () => {
    const { source } = fakeGemini(async (clock) => {
      clock.t += 5000;
      throw new DOMException('This operation was aborted', 'AbortError');
    });
    expect((await source.issue(WINDOWS)).outcome).toEqual({ kind: 'timeout' });
  });

  // @unit[gemini-token-source] @security[outbound-calls]
  it.each([
    ['an HTTP 500', () => new ApiError({ message: 'INTERNAL', status: 500 })],
    ['an HTTP 400 (window refused by Gemini, D2)', () => new ApiError({ message: 'INVALID_ARGUMENT', status: 400 })],
    ['an HTTP 403', () => new ApiError({ message: 'PERMISSION_DENIED', status: 403 })],
    ['a network failure', () => new TypeError('fetch failed')],
  ])('classifies %s as failed (REQ-0150 error, REQ-0193 error)', async (_label, error) => {
    const { source } = fakeGemini(throws(error()));
    expect((await source.issue(WINDOWS)).outcome).toEqual({ kind: 'failed' });
  });

  // @unit[gemini-token-source] @security[outbound-calls]
  it.each([
    ['without name', {}],
    ['with an empty name', { name: '' }],
    ['with a blank name', { name: '   ' }],
    ['with a name that is not a string', { name: 42 }],
  ])('classifies a malformed 2xx %s as failed', async (_label, answer) => {
    const { source } = fakeGemini(async () => answer);
    expect((await source.issue(WINDOWS)).outcome).toEqual({ kind: 'failed' });
  });

  // @unit[gemini-token-source] @security[stored-data]
  it('never copies the upstream error message, which may hold the key, into the outcome', async () => {
    const { source } = fakeGemini(throws(new ApiError({ message: `API key ${KEY} not valid`, status: 400 })));
    const result = await source.issue(WINDOWS);
    expect([result.outcome, JSON.stringify(result).includes(KEY)]).toEqual([{ kind: 'failed' }, false]);
  });
});

describe('gemini-token-source — upstream wait (0..5000 ms)', () => {
  // @unit[gemini-token-source]
  it('reports the upstream wait measured on its clock', async () => {
    const { source } = fakeGemini(async (clock) => {
      clock.t += 1234;
      return { name: 'auth_tokens/abc' };
    });
    expect((await source.issue(WINDOWS)).upstreamWaitMs).toBe(1234);
  });

  // @unit[gemini-token-source]
  it('reports the whole bounded wait, 5000 ms, on a timeout', async () => {
    const { source } = fakeGemini(async (clock) => {
      clock.t += 5000;
      throw new DOMException('This operation was aborted', 'AbortError');
    });
    expect(await source.issue(WINDOWS)).toEqual({ outcome: { kind: 'timeout' }, upstreamWaitMs: 5000 });
  });
});
