// @unit[correction-form]
// Stub of correction-form (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { ReactElement } from 'react';
import type { FieldDefinition } from './field-catalog';
import type { JourneyState, VisitorAction } from './journey-reducer';

export interface CorrectionFormProps {
  readonly state: JourneyState;
  readonly fields: readonly FieldDefinition[];
  readonly onAction: (action: VisitorAction) => void;
}

export function CorrectionForm(_props: CorrectionFormProps): ReactElement | null {
  return null;
}
