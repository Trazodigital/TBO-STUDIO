// @unit[faq-accordion]
// Unit tests of faq-accordion (docs/design/frontend.md, "Page and presentation"), written before the code.
// Requirements: REQ-0251 (only the title and six questions, no Claridad Total), REQ-0252 (at most one question
// open, the first at load, a press on another opens it and closes the former, a press on the open one closes
// it), REQ-0253 (the approved text of questions 1 to 5), REQ-0254 (question 6, fixed, whole, independent of
// any captured value), REQ-0244 (its state is local: it touches nothing of the inquiry), REQ-0228 (reduced
// motion: the answer opens without a transition), REQ-0255 (no unfounded claim). Ranges: pressed question
// 0..5, open question 0..5 or none, question count 6. Interface capture crosses the trust boundary
// (input-validation).
//
// Assumptions: the state rule is the pure function `nextOpenQuestion(open, pressed)`, which refuses a pressed
// index outside 0..5 with a RangeError; `FAQ_ITEMS` holds the six `{question, answer}` in order, and the
// glossary's term marks (_captura_) are not part of the literal texts. The component takes `{still}`; its state is
// a hook, so the markup read is the first render, with question 0 open. Markers the tests read: each question is a
// <button aria-expanded>; the answer of the open question is in the markup.
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FAQ_ITEMS, FaqAccordion, nextOpenQuestion } from './faq-accordion';

// ---- tree probe (inline: a helper module would be code in a test-only commit) ----
type Element = ReactElement<Record<string, unknown>>;
interface Found {
  el: Element;
  ancestors: Element[];
}
interface ClassLike {
  prototype?: { isReactComponent?: unknown };
}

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
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (isValidElement(node)) return textOf((node as Element).props.children as ReactNode);
  return '';
}

function plain(html: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
  const unescaped = html.replace(/&(amp|lt|gt|quot|#x27);/g, (_all, name: string) => entities[name] as string);
  const untagged = unescaped.replace(/<[^>]*>/g, ' ');
  return untagged.replace(/\s+/g, ' ').trim();
}
// ---- end of the tree probe ----

const accordion = (still = false) => render(createElement(FaqAccordion, { still }));
const questions = (tree: ReactNode) => findAll(tree, (el) => el.type === 'button' && 'aria-expanded' in el.props);

const ITEMS: [string, string][] = [
  [
    '¿Cómo funciona la captura por voz?',
    'Pulsa el micrófono y habla. El asistente, basado en Gemini Live, completa el formulario mientras conversas. Si ya escribiste un dato, te pregunta antes de cambiarlo.',
  ],
  [
    '¿Puedo completar la consulta sin usar la voz?',
    'Sí. El formulario funciona completo sin micrófono y sin crear una cuenta.',
  ],
  [
    '¿Cómo se protegen mis datos?',
    'La consulta viaja cifrada por HTTPS y los registros técnicos no incluyen tus datos personales. Si usas la voz, el audio va directamente a Gemini con una credencial temporal de un solo uso.',
  ],
  [
    '¿A dónde llega mi consulta?',
    'Al registro comercial de TBO, después de que la revisas y la confirmas. El sitio no tiene una base de datos propia.',
  ],
  [
    '¿Funciona en el móvil?',
    'Sí, el diseño se adapta a móvil y escritorio. Si el micrófono no está disponible, puedes escribir.',
  ],
  [
    '¿Qué proyectos hace TBO?',
    'Landing pages, e-commerce, aplicaciones web, rediseños o migraciones y automatización con IA. Si tu proyecto es otro, cuéntanoslo y lo evaluamos.',
  ],
];

describe('faq-accordion — the six approved questions and answers (REQ-0253, REQ-0254, question count 6..6)', () => {
  // @unit[faq-accordion]
  it('holds exactly six items, the minimum and maximum of the question count', () => {
    expect(FAQ_ITEMS.length).toBe(6);
  });

  // @unit[faq-accordion]
  it.each([0, 1, 2, 3, 4])('writes question %i with its approved text and answer (REQ-0253 happy)', (index) => {
    const [question, answer] = ITEMS[index] ?? [];
    expect([FAQ_ITEMS[index]?.question, FAQ_ITEMS[index]?.answer]).toEqual([question, answer]);
  });

  // @unit[faq-accordion]
  it('writes question 6, ¿Qué proyectos hace TBO?, with its approved answer, fixed and whole (REQ-0254)', () => {
    const [question, answer] = ITEMS[5] ?? [];
    expect([FAQ_ITEMS[5]?.question, FAQ_ITEMS[5]?.answer]).toEqual([question, answer]);
  });

  // @unit[faq-accordion]
  it('claims no response time, no unmeasured metric and no integration the product lacks (REQ-0255)', () => {
    const claims = /respuesta en|\d+\s*(horas|minutos|segundos|d[ií]as)|24\/7|99\.\d+\s*%|Airtable|HubSpot|Notion/i;
    const texts = FAQ_ITEMS.map((item) => `${item.question} ${item.answer}`);
    expect([texts.length, texts.filter((text) => claims.test(text))]).toEqual([6, []]);
  });
});

describe('faq-accordion — at most one question open (REQ-0252, open question 0..5 or none)', () => {
  // @unit[faq-accordion]
  it('opens the pressed question and closes the former one (REQ-0252 happy)', () => {
    expect([nextOpenQuestion(0, 1), nextOpenQuestion(1, 5), nextOpenQuestion(4, 0)]).toEqual([1, 5, 0]);
  });

  // @unit[faq-accordion]
  it('closes the open question when it is pressed again, leaving none open (REQ-0252 edge)', () => {
    expect([nextOpenQuestion(0, 0), nextOpenQuestion(5, 5), nextOpenQuestion(2, 3)]).toEqual([null, null, 3]);
  });

  // @unit[faq-accordion]
  it('opens the pressed question when none is open', () => {
    expect([nextOpenQuestion(null, 0), nextOpenQuestion(null, 5), nextOpenQuestion(null, 2)]).toEqual([0, 5, 2]);
  });

  // @unit[faq-accordion]
  it.each([0, 1, 2, 3, 4, 5])('leaves exactly question %i open after a press on it, whatever was open', (pressed) => {
    const after = [null, 0, 1, 2, 3, 4, 5].map((open) => nextOpenQuestion(open, pressed));
    const others = after.filter((open) => open !== pressed && open !== null);
    expect([others, after.includes(pressed)]).toEqual([[], true]);
  });

  // @unit[faq-accordion]
  it.each([-1, 6, 100])('refuses the pressed question %i, just outside 0..5, with a RangeError', (pressed) => {
    expect(() => nextOpenQuestion(0, pressed)).toThrow(RangeError);
  });
});

describe('faq-accordion — what it renders (REQ-0251, REQ-0252, REQ-0254)', () => {
  // @unit[faq-accordion]
  it('shows the title Preguntas frecuentes and six question buttons (REQ-0251 happy)', () => {
    const { html, tree } = accordion();
    const text = plain(html);
    expect([text.includes('Preguntas frecuentes'), questions(tree).length]).toEqual([true, 6]);
  });

  // @unit[faq-accordion]
  it('writes each question as the text of its button, in order', () => {
    const { tree } = accordion();
    expect(questions(tree).map((found) => textOf(found.el).trim())).toEqual(ITEMS.map(([question]) => question));
  });

  // @unit[faq-accordion]
  it('opens only the first question at load: aria-expanded true, then five false (REQ-0252 happy)', () => {
    const { tree } = accordion();
    const states = questions(tree).map((found) => String(found.el.props['aria-expanded']));
    expect(states).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
  });

  // @unit[faq-accordion]
  it('reads the answer of the open question in full (REQ-0253 happy)', () => {
    const { html } = accordion();
    expect(plain(html).includes(ITEMS[0]?.[1] ?? '')).toBe(true);
  });

  // @unit[faq-accordion]
  it('has no Claridad Total and nothing but the title and the questions (REQ-0251 edge)', () => {
    const { html, tree } = accordion();
    expect([questions(tree).length, /Claridad Total/i.test(html)]).toEqual([6, false]);
  });

  // @unit[faq-accordion]
  it('does not read any captured value: its answers are fixed (REQ-0254 edge)', () => {
    const first = accordion().html;
    const second = accordion(true).html;
    expect([plain(first).includes('Preguntas frecuentes'), plain(first) === plain(second)]).toEqual([true, true]);
  });

  // @unit[faq-accordion]
  it('opens its answer without a transition or an animation with reduced motion (REQ-0228)', () => {
    const { tree } = accordion(true);
    const styles = findAll(tree, (el) => el.props.style !== undefined).map((found) => found.el.props.style as object);
    const motion = /^(animation|transition)/;
    const animated = styles.filter((style) => Object.keys(style).some((name) => motion.test(name)));
    const classes = findAll(tree, (el) => /\b(animate|transition)/.test(String(el.props.className ?? '')));
    expect([questions(tree).length, animated.length, classes.length]).toEqual([6, 0, 0]);
  });
});

describe('faq-accordion — nothing the visitor wrote reaches it (threat capture T and E)', () => {
  // @unit[faq-accordion] @security[input-validation]
  it('renders its texts as React text, never through dangerouslySetInnerHTML', () => {
    const { tree } = accordion();
    const unsafe = findAll(tree, (el) => 'dangerouslySetInnerHTML' in el.props).length;
    expect([questions(tree).length, unsafe]).toEqual([6, 0]);
  });
});
