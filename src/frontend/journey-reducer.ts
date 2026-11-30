// @unit[journey-reducer]
// Stub of journey-reducer (docs/design/frontend.md): the unit's signature, the journey types it
// computes over, and default returns, nothing else.
import type { FieldKey } from './field-catalog';
import type { LeadOutcome } from './lead-client';

export type JourneyMode = 'capture' | 'voice-starting' | 'voice-active' | 'review' | 'submitting' | 'accepted';

export type CaptureStep = 'contact' | 'email' | 'question' | 'message' | 'correction';

export type FieldError = 'required' | 'invalid_email' | 'off_catalog' | 'too_long';

export type VoiceCloseCause = 'visitor' | 'review' | 'failure' | 'go_away';

export type VoiceFailureCode =
  | 'mic_denied'
  | 'mic_unavailable'
  | 'voice_unavailable'
  | 'provider_busy'
  | 'provider_timeout'
  | 'provider_error'
  | 'internal_error'
  | 'rate_limited'
  | 'http_error'
  | 'network'
  | 'start_timeout'
  | 'connect_failed'
  | 'channel_error';

export interface PendingConflict {
  readonly generation: number;
  readonly callId: string;
  readonly field: FieldKey;
  readonly value: string;
}

export type VoiceError = { readonly cause: 'failure'; readonly code: VoiceFailureCode } | { readonly cause: 'go_away' };

export interface JourneyState {
  readonly mode: JourneyMode;
  readonly step: CaptureStep;
  /** Active project question, 0..3: projectType, budget, timeline, industry. */
  readonly questionIndex: number;
  readonly values: Readonly<Record<FieldKey, string>>;
  readonly errors: Readonly<Partial<Record<FieldKey, FieldError>>>;
  readonly manualEdits: readonly FieldKey[];
  readonly pendingConflict: PendingConflict | null;
  /** Generation of the last voice session, 0..2^53-1; it is current only while voice is starting or active. */
  readonly voiceGeneration: number;
  readonly voiceError: VoiceError | null;
  /** Number of the last submission attempt, 0..2^53-1. */
  readonly attempt: number;
  readonly pendingAttempt: number | null;
  readonly lastOutcome: LeadOutcome | null;
}

export type ToolResult = 'ok' | 'rejected' | 'error';

export type JourneyEvent =
  | { readonly type: 'field-typed'; readonly field: FieldKey; readonly value: string }
  | { readonly type: 'continue' }
  | { readonly type: 'option-chosen'; readonly field: FieldKey; readonly code: string }
  | { readonly type: 'question-skipped' }
  | { readonly type: 'review-requested' }
  | { readonly type: 'correction-requested' }
  | { readonly type: 'submit-confirmed' }
  | { readonly type: 'submission-resolved'; readonly attempt: number; readonly outcome: LeadOutcome }
  | { readonly type: 'mic-pressed' }
  | { readonly type: 'voice-ready'; readonly generation: number }
  | { readonly type: 'voice-tool-call'; readonly generation: number; readonly callId: string }
  | { readonly type: 'voice-value-applied'; readonly generation: number; readonly callId: string; readonly field: FieldKey; readonly value: string }
  | { readonly type: 'voice-confirm-requested'; readonly generation: number; readonly callId: string; readonly field: FieldKey; readonly value: string }
  | {
      readonly type: 'voice-tool-answered';
      readonly generation: number;
      readonly callId: string;
      readonly result: ToolResult;
      readonly reason?: 'unknown_field' | 'invalid_value';
    }
  | { readonly type: 'voice-tool-cancelled'; readonly generation: number; readonly callId: string }
  | { readonly type: 'voice-closing'; readonly generation: number; readonly cause: VoiceCloseCause; readonly code?: VoiceFailureCode }
  | { readonly type: 'voice-closed'; readonly generation: number; readonly cause: VoiceCloseCause; readonly code?: VoiceFailureCode };

export type VisitorAction =
  | { readonly type: 'field-typed'; readonly field: FieldKey; readonly value: string }
  | { readonly type: 'continue' }
  | { readonly type: 'option-chosen'; readonly field: FieldKey; readonly code: string }
  | { readonly type: 'question-skipped' }
  | { readonly type: 'review-requested' }
  | { readonly type: 'correction-requested' }
  | { readonly type: 'submit-confirmed' }
  | { readonly type: 'mic-pressed' }
  | { readonly type: 'voice-proposal-decided'; readonly choice: 'accept' | 'keep' };

export function initialJourneyState(): JourneyState {
  return null as unknown as JourneyState;
}

export function journeyReducer(_state: JourneyState, _event: JourneyEvent): JourneyState {
  return null as unknown as JourneyState;
}
