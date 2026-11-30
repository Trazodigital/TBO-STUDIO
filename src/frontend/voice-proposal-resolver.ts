// @unit[voice-proposal-resolver]
// Stub of voice-proposal-resolver (docs/design/frontend.md): the unit's signature and a default return, nothing else.
import type { FieldKey } from './field-catalog';
import type { JourneyState } from './journey-reducer';

export interface VoiceCall {
  readonly id: string;
  readonly campo: unknown;
  readonly valor: unknown;
}

export type VoiceDecision =
  | { readonly kind: 'apply'; readonly field: FieldKey; readonly value: string }
  | { readonly kind: 'confirm'; readonly field: FieldKey; readonly value: string }
  | { readonly kind: 'error'; readonly reason: 'unknown_field' | 'invalid_value' };

export function resolveVoiceProposal(_state: JourneyState, _call: VoiceCall): VoiceDecision {
  return null as unknown as VoiceDecision;
}
