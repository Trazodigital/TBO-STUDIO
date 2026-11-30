// @unit[glass-select] @sdoc[REQ-0047] @sdoc[REQ-0048] @sdoc[REQ-0051] @sdoc[REQ-0056]
// Lets the visitor pick one option of a catalog with mouse or keyboard as a combobox with a
// listbox (docs/design/frontend.md, glass-select). The keyboard and pointer rules are the pure
// nextSelectView; the parent keys the component by the question, so a new question mounts a
// closed list (REQ-0056).
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import type { CatalogOption } from './field-catalog';

export interface GlassSelectProps {
  readonly field: string;
  /** 4..8 options: a catalog, plus "Prefiero no decir" in correction-form. */
  readonly options: readonly CatalogOption[];
  readonly value: string;
  readonly onChoose: (code: string) => void;
}

/** The list's own state: open or closed, and the highlighted option, 0..7. */
export interface SelectView {
  readonly open: boolean;
  readonly highlighted: number;
}

export type SelectInput =
  | { readonly kind: 'key'; readonly key: string }
  | { readonly kind: 'click-trigger' }
  | { readonly kind: 'click-option'; readonly index: number }
  | { readonly kind: 'mousedown-outside' };

export interface SelectStep {
  readonly view: SelectView;
  /** Index of the chosen option, or null when nothing was chosen. */
  readonly chosen: number | null;
}

const MIN_OPTIONS = 4;
const MAX_OPTIONS = 8;
const OPEN_KEYS: ReadonlySet<string> = new Set(['Enter', ' ', 'ArrowDown']);

const stay = (view: SelectView): SelectStep => ({ view, chosen: null });
const close = (view: SelectView): SelectStep => ({ view: { ...view, open: false }, chosen: null });

// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the pure rules with GlassSelect
export function nextSelectView(view: SelectView, input: SelectInput, optionCount: number): SelectStep {
  if (!view.open) {
    // Click, Enter, Space or ArrowDown open the list; D7 (assumed): the first option is highlighted.
    const opens = input.kind === 'click-trigger' || (input.kind === 'key' && OPEN_KEYS.has(input.key));
    const countInRange = optionCount >= MIN_OPTIONS && optionCount <= MAX_OPTIONS;
    return opens && countInRange ? stay({ open: true, highlighted: 0 }) : stay(view);
  }
  switch (input.kind) {
    case 'click-option':
      return input.index >= 0 && input.index < optionCount
        ? { view: { ...view, open: false }, chosen: input.index }
        : stay(view);
    case 'click-trigger':
    case 'mousedown-outside':
      return close(view); // closing chooses nothing (REQ-0051)
    case 'key':
      switch (input.key) {
        case 'ArrowDown':
          return stay({ ...view, highlighted: Math.min(view.highlighted + 1, optionCount - 1) }); // no wrap
        case 'ArrowUp':
          return stay({ ...view, highlighted: Math.max(view.highlighted - 1, 0) });
        case 'Enter':
          return { view: { ...view, open: false }, chosen: view.highlighted };
        case 'Escape':
        case 'Tab':
          return close(view);
        default:
          return stay(view);
      }
  }
}

export function GlassSelect({ field, options, value, onChoose }: GlassSelectProps): ReactElement | null {
  const [view, setView] = useState<SelectView>({ open: false, highlighted: 0 });
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  const apply = (input: SelectInput) => {
    const step = nextSelectView(view, input, options.length);
    setView(step.view);
    const chosen = step.chosen === null ? undefined : options[step.chosen];
    if (chosen) onChoose(chosen.code);
  };

  useEffect(() => {
    if (!view.open) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node))
        setView((current) => nextSelectView(current, { kind: 'mousedown-outside' }, options.length).view);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [view.open, options.length]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Tab') return apply({ kind: 'key', key: event.key });
    if (OPEN_KEYS.has(event.key) || event.key === 'ArrowUp' || event.key === 'Escape') event.preventDefault();
    apply({ kind: 'key', key: event.key });
  };

  const selected = options.find((option) => option.code === value);

  return (
    <div ref={root} className="relative" data-field={field}>
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={view.open}
        aria-controls={listId}
        className="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-left backdrop-blur"
        onClick={() => apply({ kind: 'click-trigger' })}
        onKeyDown={onKeyDown}
      >
        {selected ? selected.label : 'Selecciona una opción'}
      </button>
      {view.open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-2 w-full rounded-xl border border-white/20 bg-black/80 py-1 backdrop-blur"
        >
          {options.map((option, index) => (
            <li
              key={option.code}
              role="option"
              aria-selected={index === view.highlighted}
              className={
                index === view.highlighted ? 'cursor-pointer bg-white/20 px-4 py-2' : 'cursor-pointer px-4 py-2'
              }
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => apply({ kind: 'click-option', index })}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
