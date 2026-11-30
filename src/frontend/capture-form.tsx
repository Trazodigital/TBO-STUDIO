// @unit[capture-form]
// Stub of capture-form (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { ReactElement } from 'react';
import type { FieldDefinition } from './field-catalog';
import type { JourneyState, VisitorAction } from './journey-reducer';

export interface CaptureFormProps {
  readonly state: JourneyState;
  readonly fields: readonly FieldDefinition[];
  readonly onAction: (action: VisitorAction) => void;
}

export function CaptureForm(_props: CaptureFormProps): ReactElement | null {
  return null;
}
