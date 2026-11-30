// @unit[correction-form]
// Unit tests of correction-form (docs/design/frontend.md), written before the code.
// Requirements: REQ-0060, REQ-0140 (the nine values restored for direct editing and a new review
// without repeating the other steps), REQ-0061 (errors of the review check next to their field),
// REQ-0062 (editing never opens review by itself), REQ-0065 (fields kept across corrections),
// D5 (every field editable at once). Range: glass-select option count 4..8 ("Prefiero no decir"
// plus the largest catalog, 7, is the maximum 8).
// Interface capture crosses the trust boundary: values rendered as text (input-validation).
//
// Assumptions: as for capture-form (presentational, rendered with react-dom/server in a probe that
// keeps the element tree; each input's `name` is its field key; glass-select not expanded); the
// "Prefiero no decir" option has the code ""; the review button's text contains "revis".
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CorrectionForm } from './correction-form';
import type { FieldDefinition } from './field-catalog';
import { GlassSelect } from './glass-select';
import type { JourneyState, VisitorAction } from './journey-reducer';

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
  const event = fakeEvent({ currentTarget: {}, target: {} });
  const onClick = found.el.props.onClick as Handler;
  if (typeof onClick === 'function') return void onClick(event);
  const form = [...found.ancestors].reverse().find((ancestor) => ancestor.type === 'form');
  const onSubmit = form?.props.onSubmit as Handler;
  if (found.el.props.type !== 'button') onSubmit?.(event);
}

function typeInto(found: Found | undefined, value: string): void {
  if (!found) throw new Error('nothing to type in');
  const target = { value, name: found.el.props.name };
  (found.el.props.onChange as (e: unknown) => void)(fakeEvent({ target, currentTarget: target }));
}

function input(tree: ReactNode, name: string): Found | undefined {
  const isField = (el: Element) => el.type === 'input' || el.type === 'textarea';
  return findAll(tree, (el) => isField(el) && el.props.name === name)[0];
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

const VALUES = {
  name: 'Ana López',
  phone: '5512',
  company: 'Acme',
  email: 'ana@example.com',
  projectType: 'landing',
  budget: 'quote',
  timeline: '',
  industry: 'tech',
  message: 'Hola\nmundo',
};

function journey(overrides: Partial<JourneyState> = {}): JourneyState {
  return {
    mode: 'capture',
    step: 'correction',
    questionIndex: 3,
    values: VALUES,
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

function form(state: JourneyState = journey()) {
  const actions: VisitorAction[] = [];
  const onAction = vi.fn((action: VisitorAction) => void actions.push(action));
  const { html, tree } = render(createElement(CorrectionForm, { state, fields: FIELDS, onAction }), [GlassSelect]);
  return { html, tree, actions };
}

const TEXT_FIELDS = ['name', 'phone', 'company', 'email', 'message'];
const CATALOG_FIELDS = ['projectType', 'budget', 'timeline', 'industry'];
const selects = (tree: ReactNode) => findAll(tree, (el) => el.type === GlassSelect);
const selectOf = (tree: ReactNode, field: string) => selects(tree).find((entry) => entry.el.props.field === field);
const reviewButton = (tree: ReactNode) => button(tree, /revis/i);

describe('correction-form — the nine fields at once (REQ-0060, REQ-0140, D5)', () => {
  // @unit[correction-form]
  it('renders the five text fields as inputs and the four catalogs as selects, all at once', () => {
    const { tree } = form();
    const texts = TEXT_FIELDS.filter((name) => input(tree, name));
    expect([texts, selects(tree).map((entry) => entry.el.props.field)]).toEqual([
      ['name', 'phone', 'company', 'email', 'message'],
      ['projectType', 'budget', 'timeline', 'industry'],
    ]);
  });

  // @unit[correction-form]
  it('restores the nine stored values for direct editing (REQ-0060 happy)', () => {
    const { tree } = form();
    const texts = TEXT_FIELDS.map((name) => input(tree, name)?.el.props.value);
    const codes = CATALOG_FIELDS.map((field) => selectOf(tree, field)?.el.props.value);
    expect([texts, codes]).toEqual([
      ['Ana López', '5512', 'Acme', 'ana@example.com', 'Hola\nmundo'],
      ['landing', 'quote', '', 'tech'],
    ]);
  });

  // @unit[correction-form]
  it('offers no Continuar of the other steps: one review request is enough (REQ-0060, REQ-0140)', () => {
    const { tree } = form();
    expect([Boolean(reviewButton(tree)), Boolean(button(tree, /^\s*continuar\s*$/i))]).toEqual([true, false]);
  });
});

describe('correction-form — catalog selects with "Prefiero no decir" (option count 4..8)', () => {
  // @unit[correction-form]
  it('adds "Prefiero no decir" with the code "" before the catalog options', () => {
    const { tree } = form();
    const options = selectOf(tree, 'budget')?.el.props.options as { code: string; label: string }[] | undefined;
    expect(options).toEqual([{ code: '', label: 'Prefiero no decir' }, ...(FIELDS[5]?.options ?? [])]);
  });

  // @unit[correction-form]
  it('gives industry 8 options, the maximum, and budget 5', () => {
    const { tree } = form();
    const count = (field: string) => (selectOf(tree, field)?.el.props.options as unknown[] | undefined)?.length;
    expect([count('industry'), count('budget'), count('timeline'), count('projectType')]).toEqual([8, 5, 5, 7]);
  });

  // @unit[correction-form]
  it('dispatches a catalog choice as option-chosen (D5)', () => {
    const { tree, actions } = form();
    (selectOf(tree, 'industry')?.el.props.onChoose as (code: string) => void)('health');
    expect(actions).toEqual([{ type: 'option-chosen', field: 'industry', code: 'health' }]);
  });

  // @unit[correction-form]
  it('dispatches "Prefiero no decir" as option-chosen with the empty code (REQ-0050)', () => {
    const { tree, actions } = form();
    (selectOf(tree, 'projectType')?.el.props.onChoose as (code: string) => void)('');
    expect(actions).toEqual([{ type: 'option-chosen', field: 'projectType', code: '' }]);
  });
});

describe('correction-form — editing and the new review (REQ-0061, REQ-0062)', () => {
  // @unit[correction-form]
  it('dispatches each edit as field-typed and never as a review request (REQ-0062 happy)', () => {
    const { tree, actions } = form();
    typeInto(input(tree, 'company'), 'Nueva SA');
    expect(actions).toEqual([{ type: 'field-typed', field: 'company', value: 'Nueva SA' }]);
  });

  // @unit[correction-form]
  it('dispatches review-requested from its review button (REQ-0140 happy)', () => {
    const { tree, actions } = form();
    press(reviewButton(tree));
    expect(actions).toEqual([{ type: 'review-requested' }]);
  });

  // @unit[correction-form]
  it('shows Requerido next to the name after a refused review (REQ-0061 error)', () => {
    const { html } = form(journey({ values: { ...VALUES, name: '' }, errors: { name: 'required' } }));
    expect(html.includes('Requerido')).toBe(true);
  });

  // @unit[correction-form]
  it('shows Email inválido next to the email after a refused review (REQ-0061 error)', () => {
    const values = { ...VALUES, email: 'ana@localhost' };
    const { html } = form(journey({ values, errors: { email: 'invalid_email' } }));
    expect(html.includes('Email inválido')).toBe(true);
  });

  // @unit[correction-form]
  it('shows no error text when there is none', () => {
    const { html, tree } = form();
    expect([Boolean(input(tree, 'name')), /Requerido|Email inválido/.test(html)]).toEqual([true, false]);
  });

  // @unit[correction-form] @security[input-validation]
  it('gives each text input its maxLength and no browser validation (ADR-0016, REQ-0039)', () => {
    const { tree } = form();
    const props = TEXT_FIELDS.map((name) => input(tree, name)?.el.props ?? {});
    const limits = props.map((p) => p.maxLength);
    const browserChecks = props.some((p) => p.type === 'email' || Boolean(p.required));
    expect([limits, browserChecks]).toEqual([[120, 40, 120, 254, 4000], false]);
  });
});

describe('correction-form — values are text (threat capture T, E)', () => {
  // @unit[correction-form] @security[input-validation]
  it('renders markup in a stored value escaped, and uses dangerouslySetInnerHTML nowhere', () => {
    const { html, tree } = form(journey({ values: { ...VALUES, message: '<script>alert(1)</script>' } }));
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([html.includes('&lt;script&gt;'), html.includes('<script>'), unsafe]).toEqual([true, false, 0]);
  });
});
