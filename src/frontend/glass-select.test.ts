// @unit[glass-select]
// Unit tests of glass-select (docs/design/frontend.md), written before the code.
// Requirements: REQ-0047 (click, Enter, Space or ArrowDown open; arrows without wrap; Escape or a
// mousedown outside close without choosing), REQ-0048 (Enter or click chooses and closes),
// REQ-0051 (opening or closing chooses nothing), REQ-0056 (a new question mounts a closed list
// with its index reset), D7 (the highlighted index starts at 0 on open).
// Ranges: option count 4..8, highlighted index 0..7.
//
// Assumptions: the stack has no DOM test environment, so the keyboard and pointer rules are a
// pure transition exported next to the component (nextSelectView) and the component is rendered
// with react-dom/server; the trigger carries role="combobox" and aria-expanded; a list given fewer
// than 4 or more than 8 options does not open (just outside the range).
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GlassSelect, nextSelectView, type SelectView } from './glass-select';

type GlassSelectProps = ComponentProps<typeof GlassSelect>;

const CLOSED: SelectView = { open: false, highlighted: 0 };
const open = (highlighted = 0): SelectView => ({ open: true, highlighted });

const BUDGET = [
  { code: 'lt10k', label: 'Menos de $10,000 MXN' },
  { code: '10to20k', label: '$10,000 – $20,000 MXN' },
  { code: '20to30k', label: '$20,000 – $30,000 MXN' },
  { code: 'quote', label: 'Prefiero cotizar' },
];

describe('glass-select — opening (REQ-0047 happy, D7)', () => {
  // @unit[glass-select]
  it('opens on a click of the trigger with the first option highlighted', () => {
    expect(nextSelectView(CLOSED, { kind: 'click-trigger' }, 6)).toEqual({ view: open(0), chosen: null });
  });

  // @unit[glass-select]
  it.each(['Enter', ' ', 'ArrowDown'])('opens on the key %j with the first option highlighted', (key) => {
    expect(nextSelectView(CLOSED, { kind: 'key', key }, 6)).toEqual({ view: open(0), chosen: null });
  });

  // @unit[glass-select]
  it('resets the highlighted index to 0 when the list opens again (D7, REQ-0056 edge)', () => {
    const closedAfterMoving = nextSelectView(open(3), { kind: 'key', key: 'Escape' }, 6).view;
    expect(nextSelectView(closedAfterMoving, { kind: 'click-trigger' }, 6).view).toEqual(open(0));
  });

  // @unit[glass-select]
  it.each(['Tab', 'a', 'Escape'])('stays closed on the key %j', (key) => {
    expect(nextSelectView(CLOSED, { kind: 'key', key }, 6)).toEqual({ view: CLOSED, chosen: null });
  });
});

describe('glass-select — moving (highlighted index 0..7, no wrap)', () => {
  // @unit[glass-select]
  it('moves down with ArrowDown', () => {
    expect(nextSelectView(open(0), { kind: 'key', key: 'ArrowDown' }, 6)).toEqual({ view: open(1), chosen: null });
  });

  // @unit[glass-select]
  it('moves up with ArrowUp', () => {
    expect(nextSelectView(open(2), { kind: 'key', key: 'ArrowUp' }, 6)).toEqual({ view: open(1), chosen: null });
  });

  // @unit[glass-select]
  it('does not wrap above the first option: ArrowUp at 0 stays at 0 (minimum)', () => {
    expect(nextSelectView(open(0), { kind: 'key', key: 'ArrowUp' }, 6)).toEqual({ view: open(0), chosen: null });
  });

  // @unit[glass-select]
  it('does not wrap below the last of 8 options: ArrowDown at 7 stays at 7 (maximum)', () => {
    expect(nextSelectView(open(7), { kind: 'key', key: 'ArrowDown' }, 8)).toEqual({ view: open(7), chosen: null });
  });

  // @unit[glass-select]
  it('does not wrap below the last of 4 options: ArrowDown at 3 stays at 3 (smallest list)', () => {
    expect(nextSelectView(open(3), { kind: 'key', key: 'ArrowDown' }, 4)).toEqual({ view: open(3), chosen: null });
  });

  // @unit[glass-select]
  it('reaches the last of 8 options, index 7, from 6', () => {
    expect(nextSelectView(open(6), { kind: 'key', key: 'ArrowDown' }, 8)).toEqual({ view: open(7), chosen: null });
  });
});

describe('glass-select — choosing (REQ-0048)', () => {
  // @unit[glass-select]
  it('chooses the highlighted option with Enter and closes the list', () => {
    const step = nextSelectView(open(2), { kind: 'key', key: 'Enter' }, 6);
    expect(step).toEqual({ view: { open: false, highlighted: 2 }, chosen: 2 });
  });

  // @unit[glass-select]
  it('chooses the clicked option and closes the list', () => {
    const step = nextSelectView(open(0), { kind: 'click-option', index: 3 }, 6);
    expect([step.chosen, step.view.open]).toEqual([3, false]);
  });

  // @unit[glass-select]
  it('chooses the last of 8 options, index 7, by click', () => {
    expect(nextSelectView(open(0), { kind: 'click-option', index: 7 }, 8).chosen).toBe(7);
  });

  // @unit[glass-select]
  it('refuses a click on an index just outside the options (8 of 8): nothing chosen', () => {
    const step = nextSelectView(open(0), { kind: 'click-option', index: 8 }, 8);
    expect([step.chosen, step.view.open]).toEqual([null, true]);
  });
});

describe('glass-select — closing without choosing (REQ-0047 error, REQ-0051)', () => {
  // @unit[glass-select]
  it('closes on Escape without choosing', () => {
    const step = nextSelectView(open(2), { kind: 'key', key: 'Escape' }, 6);
    expect(step).toEqual({ view: { open: false, highlighted: 2 }, chosen: null });
  });

  // @unit[glass-select]
  it('closes on a mousedown outside without choosing', () => {
    const step = nextSelectView(open(1), { kind: 'mousedown-outside' }, 6);
    expect([step.view.open, step.chosen]).toEqual([false, null]);
  });

  // @unit[glass-select]
  it('chooses nothing over an open-and-close cycle (REQ-0051 happy)', () => {
    const opened = nextSelectView(CLOSED, { kind: 'click-trigger' }, 6);
    const moved = nextSelectView(opened.view, { kind: 'key', key: 'ArrowDown' }, 6);
    const closed = nextSelectView(moved.view, { kind: 'key', key: 'Escape' }, 6);
    expect([opened.chosen, moved.chosen, closed.chosen, closed.view.open]).toEqual([null, null, null, false]);
  });
});

describe('glass-select — option count 4..8', () => {
  // @unit[glass-select]
  it.each([4, 8])('opens a list of %i options (range limits)', (count) => {
    expect(nextSelectView(CLOSED, { kind: 'click-trigger' }, count).view.open).toBe(true);
  });

  // @unit[glass-select]
  it.each([3, 9])('does not open a list of %i options (just outside)', (count) => {
    expect(nextSelectView(CLOSED, { kind: 'click-trigger' }, count)).toEqual({ view: CLOSED, chosen: null });
  });
});

describe('glass-select — the rendered combobox (REQ-0056)', () => {
  const html = (value: string) => {
    const props: GlassSelectProps = { field: 'budget', options: BUDGET, value, onChoose: () => undefined };
    return renderToStaticMarkup(createElement(GlassSelect, props));
  };

  // @unit[glass-select]
  it('renders a combobox that mounts closed', () => {
    const markup = html('');
    expect([/role="combobox"/.test(markup), /aria-expanded="false"/.test(markup)]).toEqual([true, true]);
  });

  // @unit[glass-select]
  it('shows the human label of the chosen code, never the code alone', () => {
    const markup = html('quote');
    expect([markup.includes('Prefiero cotizar'), />\s*quote\s*</.test(markup)]).toEqual([true, false]);
  });
});
