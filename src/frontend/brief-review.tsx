// @unit[brief-review]
// Stub of brief-review (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { ReactElement } from 'react';
import type { FieldDefinition } from './field-catalog';
import type { JourneyState, VisitorAction } from './journey-reducer';

export interface BriefReviewProps {
  readonly state: JourneyState;
  readonly fields: readonly FieldDefinition[];
  readonly onAction: (action: VisitorAction) => void;
}

export function BriefReview(_props: BriefReviewProps): ReactElement | null {
  return null;
}
