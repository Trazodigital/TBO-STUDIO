// @unit[brief-review]
// Unit tests of brief-review (docs/design/frontend.md), written before the code.
// Requirements: REQ-0059 (nine rows in the agreed order, labels for catalogs), REQ-0141 ("Sin
// especificar" for an empty optional), REQ-0052 (labels in the brief), REQ-0057 (the message keeps its
// line breaks: one text node, '\n' included), REQ-0064, REQ-0159 (one
// explicit send), REQ-0065, REQ-0140 (correction optional), REQ-0067 (send disabled while pending),
// REQ-0068, REQ-0075, REQ-0128, REQ-0165, REQ-0203 (acceptance claims no follow-up, no reset),
// REQ-0070 (after a rejection only the correction), REQ-0072, REQ-0073, REQ-0129, REQ-0143 (after a
// technical failure the same brief can be sent again; never "not delivered").
// Interface capture crosses the trust boundary: values rendered as text (input-validation).
//
// Assumptions: as for capture-form (presentational, react-dom/server probe, handlers called
// directly); the result of the last attempt is an element with data-outcome="<kind>" (accepted,
// rejected, failed, timeout or network), since its copy is still open (D17); the correction
// button's text contains "corregir"; a value blank after trim is shown as "Sin especificar".
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BriefReview } from './brief-review';
import type { FieldDefinition } from './field-catalog';
import type { JourneyState, VisitorAction } from './journey-reducer';
import type { LeadOutcome } from './lead-client';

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

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join('');
  if (!isValidElement(node)) return '';
  return textOf((node as Element).props.children as ReactNode);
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

function button(tree: ReactNode, pattern: RegExp): Found | undefined {
  const label = (el: Element) => textOf(el.props.children as ReactNode);
  return findAll(tree, (el) => el.type === 'button' && pattern.test(label(el)))[0];
}
// ---- end of the tree probe ----

const opts = (pairs: [string, string][]) => pairs.map(([code, label]) => ({ code, label }));

const FIELDS: FieldDefinition[] = [
  { key: 'name', kind: 'text', required: true, maxLength: 120, options: [] },
  { key: 'phone', kind: 'text', required: false, maxLength: 40, options: [] },
  { key: 'company', kind: 'text', required: false, maxLength: 120, options: [] },
  { key: 'email', kind: 'email', required: true, maxLength: 254, options: [] },
  {
    key: 'projectType',
    kind: 'catalog',
    required: false,
    maxLength: null,
    options: opts([
      ['landing', 'Landing Page'],
      ['ecommerce', 'E-commerce'],
      ['webapp', 'Aplicación Web'],
      ['redesign', 'Rediseño / Migración'],
      ['automation', 'Automatización con IA'],
      ['other', 'Otro'],
    ]),
  },
  {
    key: 'budget',
    kind: 'catalog',
    required: false,
    maxLength: null,
    options: opts([
      ['lt10k', 'Menos de $10,000 MXN'],
      ['10to20k', '$10,000 – $20,000 MXN'],
      ['20to30k', '$20,000 – $30,000 MXN'],
      ['quote', 'Prefiero cotizar'],
    ]),
  },
  {
    key: 'timeline',
    kind: 'catalog',
    required: false,
    maxLength: null,
    options: opts([
      ['urgent', 'Urgente (menos de 1 mes)'],
      ['1to3', '1 – 3 meses'],
      ['3to6', '3 – 6 meses'],
      ['flexible', 'Sin fecha definida'],
    ]),
  },
  {
    key: 'industry',
    kind: 'catalog',
    required: false,
    maxLength: null,
    options: opts([
      ['retail', 'Retail / E-commerce'],
      ['health', 'Salud'],
      ['education', 'Educación'],
      ['realestate', 'Bienes Raíces'],
      ['tech', 'Tecnología / SaaS'],
      ['services', 'Servicios Profesionales'],
      ['other', 'Otro'],
    ]),
  },
  { key: 'message', kind: 'multiline', required: false, maxLength: 4000, options: [] },
];

const FULL = {
  name: 'N-Ana López',
  phone: 'P-5512',
  company: 'C-Acme',
  email: 'e-ana@example.com',
  projectType: 'webapp',
  budget: '20to30k',
  timeline: '3to6',
  industry: 'education',
  message: 'M-Hola mundo',
};

function journey(overrides: Partial<JourneyState> = {}): JourneyState {
  return {
    mode: 'review',
    step: 'message',
    questionIndex: 3,
    values: FULL,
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

function review(state: JourneyState = journey()) {
  const actions: VisitorAction[] = [];
  const onAction = vi.fn((action: VisitorAction) => void actions.push(action));
  const { html, tree } = render(createElement(BriefReview, { state, fields: FIELDS, onAction }));
  return { html, tree, actions };
}

function outcomeOf(tree: ReactNode): unknown[] {
  const results = findAll(tree, (el) => typeof el.props['data-outcome'] === 'string');
  return results.map((entry) => entry.el.props['data-outcome']);
}

const sendButton = (tree: ReactNode) => button(tree, /ENVIAR SOLICITUD/);
const correctButton = (tree: ReactNode) => button(tree, /corregir/i);
const after = (outcome: LeadOutcome) => journey({ attempt: 1, lastOutcome: outcome });
const ACCEPTED = journey({ mode: 'accepted', attempt: 1, lastOutcome: { kind: 'accepted' } });

describe('brief-review — TU BRIEF (REQ-0059, REQ-0141, REQ-0052)', () => {
  // @unit[brief-review]
  it('lists name, phone, company, email, projectType, budget, timeline, industry and message in that order', () => {
    const { html } = review();
    const shown = [
      'N-Ana López',
      'P-5512',
      'C-Acme',
      'e-ana@example.com',
      'Aplicación Web',
      '$20,000 – $30,000 MXN',
      '3 – 6 meses',
      'Educación',
      'M-Hola mundo',
    ];
    const positions = shown.map((text) => html.indexOf(text));
    const found = positions.every((position) => position >= 0);
    const ordered = positions.every((position, i) => i === 0 || position > (positions[i - 1] ?? -1));
    expect([html.includes('TU BRIEF'), found, ordered]).toEqual([true, true, true]);
  });

  // @unit[brief-review]
  it('shows catalog fields by their labels, never their codes (REQ-0059 error, REQ-0052 edge)', () => {
    const { html } = review();
    const codes = /\bwebapp\b|\b20to30k\b|\b3to6\b|\beducation\b/;
    expect([html.includes('Aplicación Web'), codes.test(html)]).toEqual([true, false]);
  });

  // @unit[brief-review]
  it('shows each empty optional as Sin especificar (REQ-0141 happy, REQ-0059 error)', () => {
    const { html } = review(journey({ values: { ...FULL, phone: '', company: '', budget: '', message: '' } }));
    expect(html.split('Sin especificar').length - 1).toBe(4);
  });

  // @unit[brief-review]
  it('never shows blank spaces as information: a blank optional is Sin especificar (REQ-0141 error)', () => {
    const { html } = review(journey({ values: { ...FULL, company: '   ' } }));
    expect(html.split('Sin especificar').length - 1).toBe(1);
  });

  // @unit[brief-review]
  it('shows no Sin especificar when every field is filled', () => {
    const { html } = review();
    expect([html.includes('TU BRIEF'), html.includes('Sin especificar')]).toEqual([true, false]);
  });
});

describe('brief-review — send and correct (REQ-0064, REQ-0065, REQ-0067, REQ-0140, REQ-0159)', () => {
  // @unit[brief-review]
  it('dispatches submit-confirmed on ENVIAR SOLICITUD (REQ-0064 happy, REQ-0159 happy)', () => {
    const { tree, actions } = review();
    press(sendButton(tree));
    expect(actions).toEqual([{ type: 'submit-confirmed' }]);
  });

  // @unit[brief-review]
  it('offers the send without any correction first (REQ-0065 happy, REQ-0140 error)', () => {
    const { tree } = review();
    expect([Boolean(sendButton(tree)), Boolean(sendButton(tree)?.el.props.disabled)]).toEqual([true, false]);
  });

  // @unit[brief-review]
  it('dispatches correction-requested on the correction action (REQ-0140 happy)', () => {
    const { tree, actions } = review();
    press(correctButton(tree));
    expect(actions).toEqual([{ type: 'correction-requested' }]);
  });

  // @unit[brief-review]
  it('disables ENVIAR SOLICITUD while submitting, so a second press sends nothing (REQ-0067)', () => {
    const { tree, actions } = review(journey({ mode: 'submitting', attempt: 1, pendingAttempt: 1 }));
    const send = sendButton(tree);
    press(send);
    expect([Boolean(send), Boolean(send?.el.props.disabled), actions]).toEqual([true, true, []]);
  });

  // @unit[brief-review]
  it('shows no result while the first attempt has not been made', () => {
    const { tree } = review();
    expect([Boolean(sendButton(tree)), outcomeOf(tree)]).toEqual([true, []]);
  });
});

describe('brief-review — the result of the last attempt', () => {
  const denial = /no (se )?(entreg|envi|recibi)[oó]|no (fue|ha sido) (entregad|enviad|recibid)|cancelad|no lleg[oó]/i;

  // @unit[brief-review]
  it('shows the acceptance with no send and no correction left (REQ-0068 happy, REQ-0075)', () => {
    const { tree } = review(ACCEPTED);
    const offered = [Boolean(sendButton(tree)), Boolean(correctButton(tree))];
    expect([outcomeOf(tree), ...offered]).toEqual([['accepted'], false, false]);
  });

  /** REQ-0128, REQ-0165, REQ-0203: received, not followed up, quoted, paid or stored for good. */
  // @unit[brief-review]
  it('claims no completed follow-up, quote, proposal, payment or account in the acceptance', () => {
    const { html, tree } = review(ACCEPTED);
    const claim =
      /seguimiento (completado|realizado|hecho)|cotizaci[oó]n|propuesta|pago|cuenta|guardad[oa] (para siempre|definitivamente)/i;
    expect([outcomeOf(tree), claim.test(html)]).toEqual([['accepted'], false]);
  });

  // @unit[brief-review]
  it('after a rejection, shows the result and only the correction action (REQ-0070 happy, REQ-0068 error)', () => {
    const { tree } = review(after({ kind: 'rejected', fields: ['email'] }));
    const offered = [Boolean(sendButton(tree)), Boolean(correctButton(tree))];
    expect([outcomeOf(tree), ...offered]).toEqual([['rejected'], false, true]);
  });

  // @unit[brief-review]
  it.each([
    ['failed', { kind: 'failed', status: 502 }],
    ['timeout', { kind: 'timeout' }],
    ['network', { kind: 'network' }],
  ] as const)(
    'after %s, offers the same brief again with ENVIAR SOLICITUD enabled (REQ-0072, REQ-0143 happy)',
    (kind, outcome) => {
      const { tree } = review(after(outcome));
      const send = sendButton(tree);
      expect([outcomeOf(tree), Boolean(send), Boolean(send?.el.props.disabled)]).toEqual([[kind], true, false]);
    },
  );

  // @unit[brief-review]
  it.each([
    ['failed', { kind: 'failed', status: 504 }],
    ['timeout', { kind: 'timeout' }],
    ['network', { kind: 'network' }],
  ] as const)(
    'after %s, never says the brief was not delivered or was cancelled (REQ-0073, REQ-0129)',
    (kind, outcome) => {
      const { html, tree } = review(after(outcome));
      expect([outcomeOf(tree), denial.test(html)]).toEqual([[kind], false]);
    },
  );

  // @unit[brief-review]
  it('keeps the nine values on screen after a failure (REQ-0072 happy)', () => {
    const { html, tree } = review(after({ kind: 'network' }));
    const kept = [html.includes('N-Ana López'), html.includes('M-Hola mundo')];
    expect([outcomeOf(tree), ...kept]).toEqual([['network'], true, true]);
  });
});

describe('brief-review — values are text (threat capture T, E)', () => {
  // @unit[brief-review] @security[input-validation]
  it('renders markup in a value escaped, and uses dangerouslySetInnerHTML nowhere', () => {
    const { html, tree } = review(journey({ values: { ...FULL, company: '<b onmouseover=alert(1)>x</b>' } }));
    const escaped = html.includes('&lt;b onmouseover=alert(1)&gt;');
    const raw = html.includes('<b onmouseover');
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([escaped, raw, unsafe]).toEqual([true, false, 0]);
  });

  // @unit[brief-review]
  it('keeps the line breaks of the message as text (REQ-0057)', () => {
    const { tree } = review(journey({ values: { ...FULL, message: 'uno\ndos' } }));
    const nodes: string[] = [];
    const collect = (node: ReactNode): void => {
      if (typeof node === 'string') return void nodes.push(node);
      if (Array.isArray(node)) return node.forEach((child) => collect(child as ReactNode));
      if (isValidElement(node)) collect((node as Element).props.children as ReactNode);
    };
    collect(tree);
    expect(nodes).toContain('uno\ndos');
  });
});
