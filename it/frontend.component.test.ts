/**
 * Component test of frontend.
 *
 * @component[frontend]
 *
 * Through its own interfaces only, each with the double the architecture declares: `capture` (the
 * scripted visitor, acting through the controller as the screens do, and the scripted microphone and
 * speakers), `token-request` (the stub token issuer), `lead-request` (the stub lead submitter),
 * `voice-channel` (the scripted Gemini Live session) and `browser-events` (the in-memory telemetry
 * sink at initializeFaro). The frontend is wired as src/main.tsx wires it (it/support/world.ts).
 *
 * Each test covers an interaction once; the rules the unit tests already show (each validation, each
 * reducer transition, each credential status) are not repeated.
 *
 * Assumptions (the assembler's, judged by the reviewer):
 * - The stubs answer what the architecture's interface data names: the credential `{token}` or an
 *   error code with token-response's status; 202 `{status: 'accepted'}`, or 400 `invalid_brief` with
 *   the named fields; a silent stub never answers.
 * - Branch A of envio, the browser's half: a 400 from the server keeps the brief and asks for a
 *   correction (lastOutcome `rejected`); the real frontend never sends a brief the server refuses.
 * - REQ-0144 is measured here, where the lead submitter can be silent: the wall-clock time, in s,
 *   from the visitor's confirmation until the attempt is no longer pending, reported at 0.01 s, the
 *   instrument's resolution (a timer fires at, or a fraction of a millisecond after, its delay).
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  BRIEF,
  openBrowser,
  recordMeasurement,
  settle,
  tearDown,
  waitForState,
  ASSISTANT_AUDIO,
  type Browser,
} from './support/world';

type TokenStub = 'credential' | 'busy';
type LeadStub = 'accepted' | 'invalid' | 'silent';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The stub token issuer and stub lead submitter, behind the browser's fetch. */
function stubs(script: { token: TokenStub; lead: LeadStub }) {
  let credentials = 0;
  return (path: string): Promise<Response> => {
    if (path === '/api/voice-token') {
      credentials += 1;
      return Promise.resolve(
        script.token === 'busy'
          ? json(503, { error: 'provider_busy' })
          : json(200, { token: `auth_tokens/stub-credential-${credentials}` }),
      );
    }
    if (path === '/api/lead') {
      if (script.lead === 'silent') return new Promise<Response>(() => undefined);
      return Promise.resolve(
        script.lead === 'invalid'
          ? json(400, { error: 'invalid_brief', fields: ['email'] })
          : json(202, { status: 'accepted' }),
      );
    }
    return Promise.resolve(new Response('Not Found', { status: 404 }));
  };
}

const open = (script: Partial<{ token: TokenStub; lead: LeadStub }> = {}): Browser =>
  openBrowser(stubs({ token: 'credential', lead: 'accepted', ...script }));

afterEach(tearDown);

describe('frontend — capture and lead-request', () => {
  it('sends the reviewed brief once, the nine trimmed fields only, and shows the acceptance on 202', async () => {
    const browser = open();
    await browser.visitor.captureAll({ ...BRIEF, name: `  ${BRIEF.name}  ` });
    await browser.visitor.review();
    await browser.visitor.submit();
    await browser.visitor.submit(); // a second press while pending
    await waitForState(browser.controller, (state) => state.mode === 'accepted');
    const posts = browser.network.calls.filter((call) => call.path === '/api/lead');
    expect([posts.length, posts[0]?.method, JSON.parse(posts[0]?.body ?? '{}')]).toEqual([1, 'POST', BRIEF]);
    expect(browser.page()).toContain('data-outcome="accepted"');
  });

  it('keeps the brief and asks for a correction when the lead submitter refuses it (envio branch A)', async () => {
    const browser = open({ lead: 'invalid' });
    await browser.visitor.captureAll();
    await browser.visitor.review();
    await browser.visitor.submit();
    const state = await waitForState(browser.controller, (next) => next.mode === 'review' && next.lastOutcome !== null);
    await browser.visitor.submit(); // no automatic resend of a refused brief
    expect([state.lastOutcome, state.values, state.pendingAttempt]).toEqual([
      { kind: 'rejected', fields: ['email'] },
      BRIEF,
      null,
    ]);
    expect(browser.network.calls.filter((call) => call.path === '/api/lead')).toHaveLength(1);
  });

  /** @sdoc[REQ-0144] */
  it(
    'gives up waiting for a silent lead submitter within 10 s, keeping the brief for a retry (REQ-0144)',
    { timeout: 20000 },
    async () => {
      const browser = open({ lead: 'silent' });
      await browser.visitor.captureAll();
      await browser.visitor.review();
      const started = performance.now();
      await browser.visitor.submit();
      const state = await waitForState(browser.controller, (next) => next.mode !== 'submitting', 15000);
      // Reported at the instrument's resolution, 0.01 s: a timer fires at or just after its delay.
      const waitedSeconds = Math.round((performance.now() - started) / 10) / 100;
      recordMeasurement('frontend', 'REQ-0144', waitedSeconds, 's');
      expect([state.mode, state.lastOutcome, state.values, state.pendingAttempt]).toEqual([
        'review',
        { kind: 'timeout' },
        BRIEF,
        null,
      ]);
      expect(waitedSeconds).toBeLessThanOrEqual(10);
    },
  );
});

describe('frontend — token-request and voice-channel', () => {
  it('asks for the microphone first, then one credential, then opens one Gemini Live session with it', async () => {
    const browser = open();
    const session = await browser.startVoice();
    expect(browser.trace).toEqual(['microphone:grant', 'POST /api/voice-token', 'live:connect']);
    expect(browser.network.calls.map((call) => [call.path, call.body])).toEqual([['/api/voice-token', '']]);
    expect([session.apiKey, session.apiVersion, session.model]).toEqual([
      'auth_tokens/stub-credential-1',
      'v1beta',
      'gemini-3.8-live',
    ]);
    expect(browser.page()).toContain('data-orb="listening"');
  });

  it('sends the captured values as conversation context once the session is ready, never as an instruction', async () => {
    const browser = open();
    await browser.visitor.fillContact();
    const session = await browser.startVoice();
    const context = session.contexts[0];
    expect([session.contexts.length, context?.turnComplete, context?.turns[0]?.role]).toEqual([1, false, 'user']);
    expect(context?.turns[0]?.parts[0]?.text).toContain(`name: ${BRIEF.name}`);
    expect(JSON.stringify(session.config)).not.toContain('systemInstruction');
  });

  it('carries the visitor audio to Gemini and plays the assistant audio', async () => {
    const browser = open();
    const session = await browser.startVoice();
    browser.audio.speak();
    session.speak(ASSISTANT_AUDIO);
    expect([session.audio.length, browser.audio.played]).toEqual([1, 1]);
  });

  it('applies a llenar_campo value and answers ok to the same call id on the same channel', async () => {
    const browser = open();
    const session = await browser.startVoice();
    session.toolCall('call-1', 'company', '  Acme Norte  ');
    await settle();
    expect(browser.controller.getState().values.company).toBe('Acme Norte');
    expect(session.toolResponses).toEqual([
      { functionResponses: [{ id: 'call-1', name: 'llenar_campo', response: { result: 'ok' } }] },
    ]);
  });

  it('closes the channel and releases the microphone before showing the brief for review', async () => {
    const browser = open();
    await browser.visitor.captureAll();
    const session = await browser.startVoice();
    await browser.visitor.review();
    const { mode } = browser.controller.getState();
    expect([mode, session.closed, browser.audio.tracks.every((track) => track.stopped)]).toEqual([
      'review',
      true,
      true,
    ]);
    expect(browser.audio.contexts.every((context) => context.closed)).toBe(true);
  });

  it('returns to capture with a recoverable error, and opens no session, when the token issuer fails', async () => {
    const browser = open({ token: 'busy' });
    await browser.visitor.fillContact();
    await browser.visitor.pressMic();
    const state = await waitForState(browser.controller, (next) => next.mode === 'capture' && next.voiceError !== null);
    expect([state.voiceError, state.values.name, browser.live.connects.length]).toEqual([
      { cause: 'failure', code: 'provider_busy' },
      BRIEF.name,
      0,
    ]);
    expect([browser.audio.tracks.every((track) => track.stopped), browser.page()]).toEqual([
      true,
      expect.stringContaining('data-voice-error="failure"'),
    ]);
  });
});

describe('frontend — browser-events', () => {
  it('hands each flow boundary to Faro as an allowlisted event, its metadata stripped to the app name', async () => {
    const browser = open();
    await browser.visitor.fillContact();
    const [config] = browser.faro.configs;
    expect(browser.faro.events.map((event) => event.event)).toEqual([
      'tbo.recorrido_general.start',
      'tbo.contacto.start',
      'tbo.contacto.end',
    ]);
    expect(browser.faro.metas.every((meta) => JSON.stringify(meta) === '{"app":{"name":"tbo-capture"}}')).toBe(true);
    expect([browser.faro.configs.length, config?.instrumentations, config?.sessionTracking]).toEqual([
      1,
      [],
      { enabled: false },
    ]);
  });
});
