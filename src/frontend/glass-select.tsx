// @unit[glass-select]
// Stub of glass-select (docs/design/frontend.md): the unit's signature and default returns, nothing else.
import type { ReactElement } from 'react';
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

export function nextSelectView(_view: SelectView, _input: SelectInput, _optionCount: number): SelectStep {
  return null as unknown as SelectStep;
}

export function GlassSelect(_props: GlassSelectProps): ReactElement | null {
  return null;
}
