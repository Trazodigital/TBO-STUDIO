// @unit[voice-control]
// Unit tests of voice-control (docs/design/frontend.md), written before the code.
// Requirements: REQ-0089, REQ-0149 (listening and "ESCUCHANDO VOZ ACTIVA" only in voice-active),
// REQ-0131 (solving on load), REQ-0083 (the mic does nothing while starting), REQ-0148 (explicit
// press), REQ-0116, REQ-0155 (no mic from review on, orb solving), REQ-0086 (a provider_busy says
// busy, never a session count), REQ-0112, REQ-0151 (recoverable error after a failure or GoAway,
// data kept), REQ-0113 (no claim that the quota was released), REQ-0098, REQ-0152 (confirmation
// with both values, accept and keep), REQ-0109 (solving after close).
// Interface voice-channel crosses the trust boundary: a proposed value is shown as text
// (input-validation).
//
// Assumptions: as for capture-form (presentational, react-dom/server probe, handlers called
// directly); the orb's wrapper carries data-orb="listening" or "solving" (thinking-orbs states);
// the mic button's aria-label contains "micrófono"; the recoverable error carries
// data-voice-error; the confirmation's buttons carry data-choice="accept" and "keep"; the busy
// message contains a form of "ocupado" (copy otherwise open, D17).
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { JourneyState, VisitorAction } from './journey-reducer';
import { VoiceControl } from './voice-control';

// ---- tree probe (inline: a helper module would be code in a test-only commit) ----
type Element = ReactElement<Record<string, unknown>>;
interface Found {
  el: Element;
  ancestors: Element[];
}
interface ClassLike {
  prototype?: { isReactComponent?: unknown };
}
type Handler = ((e: unknown) => void) | undefined;

function expand(node: ReactNode, leaves: Set<unknown>): ReactNode {
  if (Array.isArray(node)) return node.map((child) => expand(child as ReactNode, leaves));
  if (!isValidElement(node)) return node;
  const element = node as Element;
  const type = element.type as unknown;
  if (leaves.has(type)) return node;
  if (typeof type === 'function' && !(type as ClassLike).prototype?.isReactComponent) {
    return expand((type as (props: unknown) => ReactNode)(element.props), leaves);
  }
  if (typeof type === 'object' && type !== null) {
    const wrapper = type as { render?: (props: unknown, ref: unknown) => ReactNode; type?: unknown };
    if (typeof wrapper.render === 'function') return expand(wrapper.render(element.props, null), leaves);
    if (wrapper.type !== undefined) {
      return expand(createElement(wrapper.type as never, element.props as never), leaves);
    }
  }
  if (element.props.children === undefined) return node;
  return cloneElement(element, { children: expand(element.props.children as ReactNode, leaves) } as never);
}

function render(element: ReactElement, leaves: unknown[] = []) {
  let tree: ReactNode = null;
  function Probe(): ReactElement {
    tree = expand(element, new Set(leaves));
    return createElement(Fragment, null, tree);
  }
  const html = renderToStaticMarkup(createElement(Probe));
  return { html, tree: tree as ReactNode };
}

function walk(node: ReactNode, visit: (found: Found) => void, ancestors: Element[] = []): void {
  if (Array.isArray(node)) return node.forEach((child) => walk(child as ReactNode, visit, ancestors));
  if (!isValidElement(node)) return;
  const element = node as Element;
  visit({ el: element, ancestors });
  walk(element.props.children as ReactNode, visit, [...ancestors, element]);
}

function findAll(tree: ReactNode, predicate: (el: Element) => boolean): Found[] {
  const found: Found[] = [];
  walk(tree, (entry) => {
    if (predicate(entry.el)) found.push(entry);
  });
  return found;
}

const fakeEvent = (extra: Record<string, unknown> = {}) => ({
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
  nativeEvent: { isComposing: false },
  ...extra,
});

function press(found: Found | undefined): void {
  if (!found) throw new Error('nothing to press');
  if (found.el.props.disabled) return;
  const event = fakeEvent({ currentTarget: {}, target: {} });
  const onClick = found.el.props.onClick as Handler;
  if (typeof onClick === 'function') return void onClick(event);
  const form = [...found.ancestors].reverse().find((ancestor) => ancestor.type === 'form');
  const onSubmit = form?.props.onSubmit as Handler;
  if (found.el.props.type !== 'button') onSubmit?.(event);
}
// ---- end of the tree probe ----

const EMPTY = {
  name: '',
  phone: '',
  company: '',
  email: '',
  projectType: '',
  budget: '',
  timeline: '',
  industry: '',
  message: '',
};

function journey(overrides: Partial<JourneyState> = {}): JourneyState {
  return {
    mode: 'capture',
    step: 'contact',
    questionIndex: 0,
    values: EMPTY,
    errors: {},
    manualEdits: [],
    pendingConflict: null,
    voiceGeneration: 0,
    voiceError: null,
    attempt: 0,
    pendingAttempt: null,
    lastOutcome: null,
    ...overrides,
  };
}

/** The state after a voice session of generation 1 was closed with this recoverable error. */
const closedWith = (error: JourneyState['voiceError']) => journey({ voiceGeneration: 1, voiceError: error });

function control(state: JourneyState) {
  const actions: VisitorAction[] = [];
  const onAction = vi.fn((action: VisitorAction) => void actions.push(action));
  const { html, tree } = render(createElement(VoiceControl, { state, onAction }));
  return { html, tree, actions };
}

function orb(tree: ReactNode): unknown[] {
  const orbs = findAll(tree, (el) => typeof el.props['data-orb'] === 'string');
  return orbs.map((entry) => entry.el.props['data-orb']);
}

function mic(tree: ReactNode): Found | undefined {
  const label = (el: Element) => String(el.props['aria-label'] ?? '');
  return findAll(tree, (el) => el.type === 'button' && /micr[oó]fono/i.test(label(el)))[0];
}

const voiceError = (tree: ReactNode) => findAll(tree, (el) => el.props['data-voice-error'] !== undefined);

function choice(tree: ReactNode, value: 'accept' | 'keep'): Found | undefined {
  return findAll(tree, (el) => el.props['data-choice'] === value)[0];
}

describe('voice-control — the orb and the voice state (REQ-0089, REQ-0131, REQ-0149)', () => {
  // @unit[voice-control]
  it('shows the orb solving and no ESCUCHANDO VOZ ACTIVA in capture (REQ-0131 happy)', () => {
    const { html, tree } = control(journey());
    expect([orb(tree), html.includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([['solving'], false]);
  });

  // @unit[voice-control]
  it('stays solving while voice is starting: not ready yet (REQ-0089 error)', () => {
    const { html, tree } = control(journey({ mode: 'voice-starting', voiceGeneration: 1 }));
    expect([orb(tree), html.includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([['solving'], false]);
  });

  // @unit[voice-control]
  it('shows listening and ESCUCHANDO VOZ ACTIVA in voice-active (REQ-0089 happy, REQ-0149 happy)', () => {
    const { html, tree } = control(journey({ mode: 'voice-active', voiceGeneration: 1 }));
    expect([orb(tree), html.includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([['listening'], true]);
  });

  // @unit[voice-control]
  it.each(['review', 'submitting', 'accepted'] as const)('is solving in %s (REQ-0116 happy, REQ-0109)', (mode) => {
    const { html, tree } = control(journey({ mode }));
    expect([orb(tree), html.includes('ESCUCHANDO VOZ ACTIVA')]).toEqual([['solving'], false]);
  });

  // @unit[voice-control]
  it('is solving after a failed start (REQ-0149 error)', () => {
    const { tree } = control(closedWith({ cause: 'failure', code: 'connect_failed' }));
    expect(orb(tree)).toEqual(['solving']);
  });
});

describe('voice-control — the mic button (REQ-0083, REQ-0116, REQ-0148)', () => {
  // @unit[voice-control]
  it('dispatches mic-pressed on a press in capture (REQ-0148 happy)', () => {
    const { tree, actions } = control(journey());
    press(mic(tree));
    expect(actions).toEqual([{ type: 'mic-pressed' }]);
  });

  // @unit[voice-control]
  it('does nothing on a press while voice is starting (REQ-0083 error)', () => {
    const { tree, actions } = control(journey({ mode: 'voice-starting', voiceGeneration: 1 }));
    const button = mic(tree);
    press(button);
    expect([Boolean(button), actions]).toEqual([true, []]);
  });

  // @unit[voice-control]
  it('dispatches mic-pressed on a press in voice-active, to turn voice off', () => {
    const { tree, actions } = control(journey({ mode: 'voice-active', voiceGeneration: 1 }));
    press(mic(tree));
    expect(actions).toEqual([{ type: 'mic-pressed' }]);
  });

  // @unit[voice-control]
  it.each(['review', 'submitting', 'accepted'] as const)(
    'hides the mic in %s (REQ-0116 error, REQ-0155 error)',
    (mode) => {
      const { tree, html } = control(journey({ mode }));
      expect([orb(tree).length, Boolean(mic(tree)), html.length > 0]).toEqual([1, false, true]);
    },
  );

  // @unit[voice-control]
  it('dispatches nothing while nobody presses (REQ-0148 error)', () => {
    const { tree, actions } = control(journey());
    expect([Boolean(mic(tree)), actions]).toEqual([true, []]);
  });
});

describe('voice-control — the recoverable error (REQ-0086, REQ-0112, REQ-0113, REQ-0151)', () => {
  // @unit[voice-control]
  it.each([
    ['failure', { cause: 'failure', code: 'connect_failed' }],
    ['failure', { cause: 'failure', code: 'channel_error' }],
    ['failure', { cause: 'failure', code: 'network' }],
    ['failure', { cause: 'failure', code: 'mic_denied' }],
    ['go_away', { cause: 'go_away' }],
  ] as const)('shows the recoverable error after a %s close (REQ-0112 happy, REQ-0151 error)', (_cause, error) => {
    const { tree } = control(journey({ voiceGeneration: 1, voiceError: error }));
    expect([voiceError(tree).length, Boolean(mic(tree))]).toEqual([1, true]);
  });

  // @unit[voice-control]
  it('shows no error after a close by the visitor or the review', () => {
    const { tree } = control(journey({ voiceGeneration: 1, voiceError: null }));
    expect([Boolean(mic(tree)), voiceError(tree).length]).toEqual([true, 0]);
  });

  // @unit[voice-control]
  it('says the voice service is busy for provider_busy, never a number of sessions (REQ-0086 error)', () => {
    const { html, tree } = control(closedWith({ cause: 'failure', code: 'provider_busy' }));
    const sessionCount = /\d+\s*sesi[oó]n|sesiones (activas|en uso|abiertas)|l[ií]mite de sesiones/i;
    expect([voiceError(tree).length, /ocupad/i.test(html), sessionCount.test(html)]).toEqual([1, true, false]);
  });

  // @unit[voice-control]
  it('does not claim the provider quota is free again after a close (REQ-0113)', () => {
    const { html, tree } = control(closedWith({ cause: 'failure', code: 'rate_limited' }));
    const freed = /cuota (liberada|disponible)|disponible de inmediato|ya puedes usar la voz/i;
    expect([voiceError(tree).length, freed.test(html)]).toEqual([1, false]);
  });
});

describe('voice-control — the confirmation of a voice replacement (REQ-0098, REQ-0152)', () => {
  function conflict(value = 'VOZ-Globex'): JourneyState {
    return journey({
      mode: 'voice-active',
      voiceGeneration: 1,
      values: { ...EMPTY, company: 'MANUAL-Acme' },
      manualEdits: ['company'],
      pendingConflict: { generation: 1, callId: 'fc-1', field: 'company', value },
    });
  }

  // @unit[voice-control]
  it('shows both values, the manual one and the proposed one', () => {
    const { html, tree } = control(conflict());
    const values = [html.includes('MANUAL-Acme'), html.includes('VOZ-Globex')];
    expect([Boolean(choice(tree, 'accept')), ...values]).toEqual([true, true, true]);
  });

  // @unit[voice-control]
  it('dispatches the acceptance (REQ-0098 happy)', () => {
    const { tree, actions } = control(conflict());
    press(choice(tree, 'accept'));
    expect(actions).toEqual([{ type: 'voice-proposal-decided', choice: 'accept' }]);
  });

  // @unit[voice-control]
  it('dispatches the decision to keep the manual value (REQ-0098 error, REQ-0152 happy)', () => {
    const { tree, actions } = control(conflict());
    press(choice(tree, 'keep'));
    expect(actions).toEqual([{ type: 'voice-proposal-decided', choice: 'keep' }]);
  });

  // @unit[voice-control]
  it('shows no confirmation when none is pending', () => {
    const { tree } = control(journey({ mode: 'voice-active', voiceGeneration: 1 }));
    const choices = [Boolean(choice(tree, 'accept')), Boolean(choice(tree, 'keep'))];
    expect([orb(tree), ...choices]).toEqual([['listening'], false, false]);
  });

  // @unit[voice-control] @security[input-validation]
  it('renders a proposed value carrying markup as escaped text', () => {
    const { html, tree } = control(conflict('<img src=x onerror=alert(1)>'));
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    const escaped = [html.includes('&lt;img src=x'), html.includes('<img src=x')];
    expect([Boolean(choice(tree, 'keep')), ...escaped, unsafe]).toEqual([true, true, false, 0]);
  });
});

// Change request #44, the minimal voice panel (REQ-0261 to REQ-0265, REQ-0229, REQ-0083). Ranges: orb size 64..64
// px. Assumptions of this block: `VoiceControl` takes `{state, still, onAction}`, `still` being the reduced
// motion of the page; the state line is the only visible text besides the notice and the confirmation, and the
// mic button has none (an aria-label only); the orb wrapper (the element with `data-orb`) carries its size as
// `size`, `data-orb-size`, or a `width` of its style, and `data-orb-paused` is true under reduced motion; the
// hover scale is a `hover:scale-` class of the panel, absent under reduced motion.
describe('voice-control — the minimal panel (REQ-0261, REQ-0262, REQ-0263, REQ-0264, REQ-0265)', () => {
  function textOf(node: ReactNode): string {
    if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join('');
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (isValidElement(node)) return textOf((node as Element).props.children as ReactNode);
    return '';
  }
  const lines = (tree: ReactNode) => textOf(tree).replace(/\s+/g, ' ').trim();
  const still = (state: JourneyState, reduced: boolean) => {
    const onAction = vi.fn();
    return render(createElement(VoiceControl, { state, still: reduced, onAction } as never));
  };
  const STATES: [string, JourneyState, string][] = [
    ['capture', journey(), 'MODO REPOSO ACTIVO'],
    ['voice-starting', journey({ mode: 'voice-starting', voiceGeneration: 1 }), 'Conectando'],
    ['voice-active', journey({ mode: 'voice-active', voiceGeneration: 1 }), 'ESCUCHANDO VOZ ACTIVA'],
    ['review', journey({ mode: 'review' }), 'MODO REPOSO ACTIVO'],
    ['submitting', journey({ mode: 'submitting' }), 'MODO REPOSO ACTIVO'],
    ['accepted', journey({ mode: 'accepted' }), 'MODO REPOSO ACTIVO'],
  ];
  const FAILED = { cause: 'failure', code: 'connect_failed' } as const;
  const LATE = ['review', 'submitting', 'accepted'] as const;

  // @unit[voice-control]
  it.each(STATES)('in %s says only its state line, %j (REQ-0261, REQ-0262)', (_mode, state, line) => {
    const { tree } = control(state);
    expect(lines(tree)).toBe(line);
  });

  // @unit[voice-control]
  it.each(STATES)('in %s has no heading, no Gemini Live badge and no text box (REQ-0262 error)', (_mode, state) => {
    const { html, tree } = control(state);
    const headings = findAll(tree, (el) => typeof el.type === 'string' && /^h[1-6]$/.test(el.type));
    const boxes = findAll(tree, (el) => el.type === 'input' || el.type === 'textarea' || el.type === 'select');
    expect([orb(tree).length, headings.length, /gemini live/i.test(html), boxes.length]).toEqual([1, 0, false, 0]);
  });

  // @unit[voice-control]
  it('shows the mic button with no visible text in capture, starting and active (REQ-0261, REQ-0263)', () => {
    const labelled = ['capture', 'voice-starting', 'voice-active'].map((mode) => {
      const state = journey({ mode: mode as JourneyState['mode'], voiceGeneration: 1 });
      const button = mic(control(state).tree);
      return [Boolean(button), textOf(button?.el).trim()];
    });
    expect(labelled).toEqual([
      [true, ''],
      [true, ''],
      [true, ''],
    ]);
  });

  // @unit[voice-control]
  it('disables the mic while voice starts, and leaves it enabled in capture and voice-active (REQ-0263, REQ-0083)', () => {
    const disabled = (state: JourneyState) => Boolean(mic(control(state).tree)?.el.props.disabled);
    expect([
      disabled(journey({ mode: 'voice-starting', voiceGeneration: 1 })),
      disabled(journey()),
      disabled(journey({ mode: 'voice-active', voiceGeneration: 1 })),
    ]).toEqual([true, false, false]);
  });

  // @unit[voice-control]
  it('draws the orb 64 px wide, the only size (orb size 64..64)', () => {
    const { tree } = control(journey());
    const wrapper = findAll(tree, (el) => typeof el.props['data-orb'] === 'string')[0]?.el;
    const style = (wrapper?.props.style ?? {}) as { width?: unknown };
    const declared = [wrapper?.props.size, wrapper?.props['data-orb-size'], style.width];
    const sizes = declared.filter((value) => value !== undefined);
    expect(sizes.map((value) => parseInt(String(value), 10))).toContain(64);
  });

  // @unit[voice-control]
  it('keeps the orb paused under reduced motion and animated otherwise, with the state line still said (REQ-0229)', () => {
    const paused = (reduced: boolean) => {
      const { tree } = still(journey({ mode: 'voice-active', voiceGeneration: 1 }), reduced);
      const wrapper = findAll(tree, (el) => typeof el.props['data-orb'] === 'string')[0]?.el;
      return [String(wrapper?.props['data-orb-paused']) === 'true', lines(tree)];
    };
    expect([paused(true), paused(false)]).toEqual([
      [true, 'ESCUCHANDO VOZ ACTIVA'],
      [false, 'ESCUCHANDO VOZ ACTIVA'],
    ]);
  });

  // @unit[voice-control]
  it('has no hover scale under reduced motion, and has it otherwise (REQ-0229)', () => {
    const scaled = (reduced: boolean) => {
      const { tree } = still(journey(), reduced);
      return findAll(tree, (el) => /\bhover:scale-/.test(String(el.props.className ?? ''))).length > 0;
    };
    expect([scaled(true), scaled(false)]).toEqual([false, true]);
  });

  // @unit[voice-control]
  it('shows the recoverable notice in capture, with the state line and the mic, until the mic is pressed (REQ-0264 happy)', () => {
    const { tree } = control(closedWith(FAILED));
    const idle = lines(tree).startsWith('MODO REPOSO ACTIVO');
    expect([voiceError(tree).length, idle, Boolean(mic(tree))]).toEqual([1, true, true]);
  });

  // @unit[voice-control]
  it('keeps the notice while the visitor types: the state it reads still has the error (REQ-0264 edge)', () => {
    const typing = closedWith(FAILED);
    const typed = { ...typing, values: { ...EMPTY, name: 'Ana' }, manualEdits: ['name'] } as JourneyState;
    expect(voiceError(control(typed).tree).length).toBe(1);
  });

  // @unit[voice-control]
  it('shows the notice again in the correction step that came back from the review (REQ-0264 edge)', () => {
    const correction = { ...closedWith(FAILED), step: 'correction' } as JourneyState;
    expect(voiceError(control(correction).tree).length).toBe(1);
  });

  // @unit[voice-control]
  it('clears nothing itself on a mic press: it asks with mic-pressed and the next state drops the notice (REQ-0264)', () => {
    const { tree, actions } = control(closedWith(FAILED));
    press(mic(tree));
    const next = control(journey({ mode: 'voice-starting', voiceGeneration: 2 }));
    expect([actions, voiceError(next.tree).length]).toEqual([[{ type: 'mic-pressed' }], 0]);
  });

  // @unit[voice-control]
  it.each(LATE)('shows no notice in %s, even with an error in the state (REQ-0265)', (mode) => {
    const { tree } = control(journey({ mode, voiceGeneration: 1, voiceError: FAILED }));
    expect([voiceError(tree).length, Boolean(mic(tree)), lines(tree)]).toEqual([0, false, 'MODO REPOSO ACTIVO']);
  });
});
