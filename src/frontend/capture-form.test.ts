// @unit[capture-form]
// Unit tests of capture-form (docs/design/frontend.md), written before the code.
// Requirements: contact REQ-0030, REQ-0031, REQ-0033, REQ-0035, REQ-0131, REQ-0135, REQ-0191; email
// REQ-0038, REQ-0039, REQ-0044, REQ-0137; questions REQ-0046, REQ-0048, REQ-0049, REQ-0050, REQ-0056,
// REQ-0139; message REQ-0057, REQ-0058. ADR-0016 (maxLength). Ranges: compact row value width
// 0..55 % of the row, message rows 3..3.
// Interface capture crosses the trust boundary: every value is rendered as React text, never
// through dangerouslySetInnerHTML (threat capture T and E) — template input-validation.
//
// Assumptions (the stack has no DOM test environment): the form is presentational — it gets the
// state, the field definitions and an onAction callback as props (container-presentational); it is
// rendered with react-dom/server inside a probe that also keeps its element tree, whose handlers
// are called directly; each input carries the field key as its `name`; a compact row's value is
// cut by a style of maxWidth 55 % with an ellipsis; glass-select is not expanded (its own tests).
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CaptureForm } from './capture-form';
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

function pressEnter(found: Found | undefined) {
  if (!found) throw new Error('nothing to press Enter in');
  const value = found.el.props.value;
  const event = fakeEvent({
    key: 'Enter',
    code: 'Enter',
    shiftKey: false,
    currentTarget: { value },
    target: { value },
  });
  (found.el.props.onKeyDown as Handler)?.(event);
  if (found.el.type === 'input' && event.preventDefault.mock.calls.length === 0) {
    const form = [...found.ancestors].reverse().find((ancestor) => ancestor.type === 'form');
    (form?.props.onSubmit as Handler)?.(event);
  }
  return event;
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

const styleOf = (el: Element) => (el.props.style ?? {}) as Record<string, unknown>;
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

function form(state: JourneyState) {
  const actions: VisitorAction[] = [];
  const onAction = vi.fn((action: VisitorAction) => void actions.push(action));
  const { html, tree } = render(createElement(CaptureForm, { state, fields: FIELDS, onAction }), [GlassSelect]);
  return { html, tree, actions, onAction };
}

const ANSWERED = { ...EMPTY, name: 'Ana', email: 'ana@example.com' };
const AT_EMAIL = journey({ step: 'email', values: { ...EMPTY, name: 'Ana', phone: '5512', company: 'Acme' } });
function AT_QUESTION(index: number, values: Partial<typeof EMPTY> = {}): JourneyState {
  return journey({ step: 'question', questionIndex: index, values: { ...ANSWERED, ...values } });
}
const AT_MESSAGE = journey({ step: 'message', values: ANSWERED });

describe('capture-form — contact (REQ-0030, REQ-0131, REQ-0135, REQ-0191)', () => {
  // @unit[capture-form]
  it('shows DATOS DE CONTACTO with name, phone and company from the start', () => {
    const { html, tree } = form(journey());
    const shown = ['name', 'phone', 'company'].map((name) => Boolean(input(tree, name)));
    expect([html.includes('DATOS DE CONTACTO'), ...shown]).toEqual([true, true, true, true]);
  });

  // @unit[capture-form]
  it('offers no choice of manual or voice route before the fields (REQ-0030 edge, REQ-0131 error)', () => {
    const { tree } = form(journey());
    const choice = button(tree, /manual|por voz|elegir|elige/i);
    expect([Boolean(input(tree, 'name')), Boolean(choice)]).toEqual([true, false]);
  });

  // @unit[capture-form]
  it('dispatches each keystroke of the name as field-typed, never as Continuar (REQ-0033)', () => {
    const { tree, actions } = form(journey());
    typeInto(input(tree, 'name'), 'Ana');
    expect(actions).toEqual([{ type: 'field-typed', field: 'name', value: 'Ana' }]);
  });

  // @unit[capture-form]
  it('dispatches continue on Continuar', () => {
    const { tree, actions } = form(journey({ values: { ...EMPTY, name: 'Ana' } }));
    press(button(tree, /continuar/i));
    expect(actions).toEqual([{ type: 'continue' }]);
  });

  // @unit[capture-form]
  it.each(['name', 'phone', 'company'])('turns Enter in the %s input into continue only, once (REQ-0035)', (name) => {
    const { tree, actions } = form(journey({ values: { ...EMPTY, name: 'Ana' } }));
    pressEnter(input(tree, name));
    expect(actions).toEqual([{ type: 'continue' }]);
  });

  // @unit[capture-form]
  it('shows Requerido next to the name and keeps DATOS DE CONTACTO (REQ-0031 happy, REQ-0135 error)', () => {
    const { html } = form(journey({ errors: { name: 'required' } }));
    expect([html.includes('Requerido'), html.includes('DATOS DE CONTACTO')]).toEqual([true, true]);
  });

  // @unit[capture-form]
  it('shows no Requerido when the name has no error (REQ-0206)', () => {
    const { html, tree } = form(journey({ values: { ...EMPTY, name: 'Ana' } }));
    expect([Boolean(input(tree, 'name')), html.includes('Requerido')]).toEqual([true, false]);
  });

  // @unit[capture-form]
  it('shows the stored values in the inputs', () => {
    const { tree } = form(journey({ values: { ...EMPTY, name: 'Ana', phone: '5512', company: 'Acme' } }));
    const values = ['name', 'phone', 'company'].map((name) => input(tree, name)?.el.props.value);
    expect(values).toEqual(['Ana', '5512', 'Acme']);
  });

  // @unit[capture-form] @security[input-validation]
  it('gives each contact input its maxLength: name 120, phone 40, company 120 (ADR-0016)', () => {
    const { tree } = form(journey());
    const limits = ['name', 'phone', 'company'].map((name) => input(tree, name)?.el.props.maxLength);
    expect(limits).toEqual([120, 40, 120]);
  });
});

describe('capture-form — email (REQ-0038, REQ-0039, REQ-0135)', () => {
  // @unit[capture-form]
  it('replaces the contact fields with Correo Corporativo (REQ-0135 happy)', () => {
    const { html, tree } = form(AT_EMAIL);
    const shown = [Boolean(input(tree, 'email')), Boolean(input(tree, 'name'))];
    expect([html.includes('Correo Corporativo'), ...shown]).toEqual([true, true, false]);
  });

  // @unit[capture-form] @security[input-validation]
  it('uses no browser validation: no type="email", no required, and maxLength 254 (REQ-0039 error, ADR-0016)', () => {
    const { tree } = form(AT_EMAIL);
    const props = input(tree, 'email')?.el.props ?? {};
    const browserChecks = [props.type === 'email', Boolean(props.required)];
    expect([Boolean(input(tree, 'email')), ...browserChecks, props.maxLength]).toEqual([true, false, false, 254]);
  });

  // @unit[capture-form]
  it('shows Email inválido for an invalid_email error (REQ-0039 happy)', () => {
    const { html } = form(journey({ ...AT_EMAIL, errors: { email: 'invalid_email' } }));
    expect(html.includes('Email inválido')).toBe(true);
  });

  // @unit[capture-form]
  it('shows Requerido for a required error on the email (REQ-0038)', () => {
    const { html } = form(journey({ ...AT_EMAIL, errors: { email: 'required' } }));
    expect([html.includes('Requerido'), html.includes('Email inválido')]).toEqual([true, false]);
  });

  // @unit[capture-form]
  it('turns Enter in the email input into continue only (REQ-0035)', () => {
    const { tree, actions } = form(AT_EMAIL);
    pressEnter(input(tree, 'email'));
    expect(actions).toEqual([{ type: 'continue' }]);
  });

  // @unit[capture-form]
  it('dispatches the email typed as field-typed (REQ-0040)', () => {
    const { tree, actions } = form(AT_EMAIL);
    typeInto(input(tree, 'email'), 'ana@');
    expect(actions).toEqual([{ type: 'field-typed', field: 'email', value: 'ana@' }]);
  });
});

describe('capture-form — project questions (REQ-0044, REQ-0046, REQ-0048..REQ-0050, REQ-0056, REQ-0137, REQ-0139)', () => {
  const selects = (tree: ReactNode) => findAll(tree, (el) => el.type === GlassSelect);
  const compactRows = (tree: ReactNode) => findAll(tree, (el) => styleOf(el).maxWidth === '55%');
  const textIn = (entry: Found) => textOf(entry.el.props.children as ReactNode);

  // @unit[capture-form]
  it('shows one active question, projectType, with its six options (REQ-0046 happy)', () => {
    const { tree } = form(AT_QUESTION(0));
    const active = selects(tree);
    const options = active[0]?.el.props.options as unknown[] | undefined;
    expect([active.length, active[0]?.el.props.field, options?.length]).toEqual([1, 'projectType', 6]);
  });

  // @unit[capture-form]
  it('presents no pending question and no earlier field as a free input (REQ-0046 edge)', () => {
    const { tree } = form(AT_QUESTION(1, { projectType: 'landing' }));
    const inputs = findAll(tree, (el) => el.type === 'input' || el.type === 'textarea');
    expect([selects(tree).length, inputs.length]).toEqual([1, 0]);
  });

  // @unit[capture-form]
  it('keys the select by its question, so a new question mounts a closed list (REQ-0056)', () => {
    const { tree } = form(AT_QUESTION(2, { projectType: 'landing', budget: 'quote' }));
    expect(selects(tree).map((entry) => entry.el.key)).toEqual(['timeline']);
  });

  // @unit[capture-form]
  it('dispatches a choice as option-chosen with the field and the code (REQ-0048)', () => {
    const { tree, actions } = form(AT_QUESTION(1, { projectType: 'landing' }));
    (selects(tree)[0]?.el.props.onChoose as (code: string) => void)('20to30k');
    expect(actions).toEqual([{ type: 'option-chosen', field: 'budget', code: '20to30k' }]);
  });

  // @unit[capture-form]
  it('offers Prefiero no decir / Siguiente and dispatches question-skipped (REQ-0050)', () => {
    const { tree, actions } = form(AT_QUESTION(0));
    press(button(tree, /Prefiero no decir \/ Siguiente/));
    expect(actions).toEqual([{ type: 'question-skipped' }]);
  });

  // @unit[capture-form]
  it('stacks the confirmed email as a compact row above the question, cut at 55 % with an ellipsis (REQ-0044 happy, REQ-0137 happy)', () => {
    const { tree } = form(AT_QUESTION(0));
    const row = compactRows(tree).find((entry) => textIn(entry).includes('ana@example.com'));
    const order: Element[] = [];
    walk(tree, (entry) => order.push(entry.el));
    const select = selects(tree)[0]?.el as Element;
    const above = row ? order.indexOf(row.el) < order.indexOf(select) : null;
    expect([Boolean(row), row ? styleOf(row.el).textOverflow : null, above]).toEqual([true, 'ellipsis', true]);
  });

  // @unit[capture-form]
  it('renders the full email in its row: only the view is cut, the value is not (REQ-0044 edge)', () => {
    const long = `${'muy.largo.'.repeat(10)}nombre@empresa-con-nombre-largo.example.com`;
    const { tree } = form(AT_QUESTION(0, { email: long }));
    expect(compactRows(tree).some((entry) => textIn(entry).includes(long))).toBe(true);
  });

  // @unit[capture-form]
  it('shows answered questions by their labels, never their codes (REQ-0139 happy, REQ-0049 happy)', () => {
    const { tree } = form(AT_QUESTION(2, { projectType: 'automation', budget: 'quote' }));
    const rowText = compactRows(tree).map(textIn).join('|');
    const labels = [rowText.includes('Automatización con IA'), rowText.includes('Prefiero cotizar')];
    expect([...labels, /\bautomation\b|\bquote\b/.test(rowText)]).toEqual([true, true, false]);
  });

  // @unit[capture-form]
  it('shows a long label whole in its row: the 55 % cut is visual (REQ-0049 edge)', () => {
    const { tree } = form(AT_QUESTION(1, { projectType: 'redesign' }));
    expect(compactRows(tree).some((entry) => textIn(entry).includes('Rediseño / Migración'))).toBe(true);
  });

  // @unit[capture-form]
  it('adds no row for a skipped question (REQ-0050 happy, REQ-0139 error)', () => {
    const { tree } = form(AT_QUESTION(2, { projectType: '', budget: 'quote' }));
    const rows = compactRows(tree).map(textIn);
    const projectLabels = FIELDS[4]?.options.map((option) => option.label) ?? [];
    const quoteRows = rows.filter((text) => text.includes('Prefiero cotizar')).length;
    const projectRow = rows.some((text) => projectLabels.some((label) => text.includes(label)));
    const unspecifiedRow = rows.some((text) => text.includes('Sin especificar'));
    expect([quoteRows, projectRow, unspecifiedRow]).toEqual([1, false, false]);
  });

  /** The element that holds a confirmed value as its text carries the 55 % bound. */
  // @unit[capture-form]
  it('never lets a compact row value exceed 55 % of the row (range 0..55 %)', () => {
    const { tree } = form(AT_QUESTION(3, { projectType: 'landing', budget: 'quote', timeline: 'urgent' }));
    const textChild = (el: Element) => (typeof el.props.children === 'string' ? String(el.props.children) : '');
    const holder = (text: string) => findAll(tree, (el) => textChild(el).includes(text))[0]?.el;
    const texts = ['ana@example.com', 'Landing Page', 'Prefiero cotizar', 'Urgente (menos de 1 mes)'];
    const widths = texts.map((text) => {
      const el = holder(text);
      return el ? styleOf(el).maxWidth : null;
    });
    expect(widths).toEqual(['55%', '55%', '55%', '55%']);
  });
});

describe('capture-form — message (REQ-0057, REQ-0058, message rows 3..3)', () => {
  // @unit[capture-form] @security[input-validation]
  it('renders the message as a 3-row textarea with maxLength 4000', () => {
    const { tree } = form(AT_MESSAGE);
    const area = input(tree, 'message');
    expect([area?.el.type, area?.el.props.rows, area?.el.props.maxLength]).toEqual(['textarea', 3, 4000]);
  });

  // @unit[capture-form]
  it('lets Enter insert a line break: no action and no preventDefault (REQ-0057)', () => {
    const { tree, actions } = form(AT_MESSAGE);
    const event = pressEnter(input(tree, 'message'));
    const prevented = event.preventDefault.mock.calls.length;
    expect([Boolean(input(tree, 'message')), actions, prevented]).toEqual([true, [], 0]);
  });

  // @unit[capture-form]
  it('dispatches review-requested on Continuar of the message (REQ-0058)', () => {
    const { tree, actions } = form(AT_MESSAGE);
    press(button(tree, /continuar/i));
    expect(actions).toEqual([{ type: 'review-requested' }]);
  });

  // @unit[capture-form]
  it('dispatches the message typed, line breaks included', () => {
    const { tree, actions } = form(AT_MESSAGE);
    typeInto(input(tree, 'message'), 'uno\ndos');
    expect(actions).toEqual([{ type: 'field-typed', field: 'message', value: 'uno\ndos' }]);
  });
});

describe('capture-form — values are text, never markup (threat capture T, E)', () => {
  const CANARY = '<img src=x onerror=alert(1)>';

  // @unit[capture-form] @security[input-validation]
  it('renders a stored value with markup escaped, as text', () => {
    const { html } = form(AT_QUESTION(0, { email: `${CANARY}@x.com` }));
    const escaped = html.includes('&lt;img src=x onerror=alert(1)&gt;');
    expect([escaped, html.includes('<img src=x')]).toEqual([true, false]);
  });

  // @unit[capture-form] @security[input-validation]
  it('uses dangerouslySetInnerHTML nowhere', () => {
    const { tree, html } = form(journey({ values: { ...EMPTY, name: CANARY } }));
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([html.length > 0, unsafe]).toEqual([true, 0]);
  });
});
