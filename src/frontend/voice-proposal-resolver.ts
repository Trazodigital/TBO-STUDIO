// @unit[voice-proposal-resolver] @sdoc[REQ-0099] @sdoc[REQ-0097] @sdoc[REQ-0098] @sdoc[REQ-0054]
// Decides for one llenar_campo call, against the current state, whether to apply it, ask the
// visitor first, or answer error (docs/design/frontend.md, voice-proposal-resolver). Pure: it reads
// the state and never changes it (REQ-0162: evaluated before any update).
import type { FieldKey } from './field-catalog';
import { validateField } from './field-validator';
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

export function resolveVoiceProposal(state: JourneyState, call: VoiceCall): VoiceDecision {
  // REQ-0099: campo must be a string naming a field of the catalog, valor a string.
  if (typeof call.campo !== 'string') return { kind: 'error', reason: 'unknown_field' };
  const verdict = validateField(call.campo, typeof call.valor === 'string' ? call.valor : '');
  if (!verdict.valid && verdict.reason === 'unknown_field') return { kind: 'error', reason: 'unknown_field' };
  // REQ-0054, REQ-0106, REQ-0153: the value valid for its field, never mapped; an error carries no value (REQ-0095).
  if (typeof call.valor !== 'string' || !verdict.valid) return { kind: 'error', reason: 'invalid_value' };

  const field = call.campo as FieldKey;
  // REQ-0097, REQ-0098; D3 (assumed): a value equal to the current one is applied with no conflict.
  const edited = state.manualEdits.includes(field) && state.values[field] !== verdict.value;
  return { kind: edited ? 'confirm' : 'apply', field, value: verdict.value };
}
