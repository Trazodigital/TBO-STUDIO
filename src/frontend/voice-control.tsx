// @unit[voice-control] @sdoc[REQ-0089] @sdoc[REQ-0083] @sdoc[REQ-0086] @sdoc[REQ-0112] @sdoc[REQ-0098] @sdoc[REQ-0116]
// @sdoc[REQ-0229] @sdoc[REQ-0261] @sdoc[REQ-0262] @sdoc[REQ-0263] @sdoc[REQ-0264] @sdoc[REQ-0265]
// Renders the minimal voice panel — the orb, its state line, the mic button, the recoverable error of a session
// that failed or was ended by Gemini, and the confirmation of a voice proposal that would replace a manual edit —
// and nothing else (docs/design/frontend.md, voice-control). Presentational; every value is React text.
//
// The orb is thinking-orbs 0.3.1 and the mic icons lucide-react 0.454.0 (stack). Assumption (coder): the orb's
// state is also carried by its wrapper as data-orb, since ThinkingOrb draws on a canvas, and its pause under
// reduced motion as data-orb-paused; the theme is pinned to dark, the page's own, so no theme is detected while
// rendering; the mic button has no visible text, so its accessible name (D29, open copy) is its aria-label.
import { Mic, MicOff } from 'lucide-react';
import type { ReactElement } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import type { FieldKey } from './field-catalog';
import type { JourneyState, VisitorAction, VoiceError } from './journey-reducer';

export interface VoiceControlProps {
  readonly state: JourneyState;
  /** The page's reduced motion (REQ-0229): the orb is paused and the panel has no hover scale. */
  readonly still?: boolean;
  readonly onAction: (action: VisitorAction) => void;
}

const ORB_SIZE = 64;

const LABELS: Readonly<Record<FieldKey, string>> = {
  name: 'Nombre',
  phone: 'Teléfono',
  company: 'Empresa',
  email: 'Correo',
  projectType: 'Tipo de proyecto',
  budget: 'Presupuesto',
  timeline: 'Tiempo de entrega',
  industry: 'Industria',
  message: 'Mensaje',
};

/**
 * D17 (open copy): voice stopped, the data is kept, the mic can be pressed again. A busy provider
 * is "busy", never a number of sessions (REQ-0086); nothing claims the quota is free (REQ-0113).
 */
function errorText(error: VoiceError): string {
  const kept = 'Tus datos se conservan; puedes presionar el micrófono para intentarlo de nuevo.';
  if (error.cause === 'failure' && error.code === 'provider_busy')
    return `El servicio de voz está ocupado en este momento. ${kept}`;
  return `La voz se detuvo. ${kept}`;
}

/** The one line of state the panel says (REQ-0261, REQ-0263). */
function stateLine(mode: JourneyState['mode']): string {
  if (mode === 'voice-active') return 'ESCUCHANDO VOZ ACTIVA';
  if (mode === 'voice-starting') return 'Conectando';
  return 'MODO REPOSO ACTIVO';
}

export function VoiceControl({ state, still = false, onAction }: VoiceControlProps): ReactElement | null {
  const { mode, pendingConflict } = state;
  const listening = mode === 'voice-active';
  const voiceOpen = mode === 'voice-starting' || mode === 'voice-active';
  // REQ-0116, REQ-0155, REQ-0265: from review on there is no mic and no notice.
  const micShown = mode === 'capture' || voiceOpen;
  const starting = mode === 'voice-starting';
  const orbState = listening ? 'listening' : 'solving';

  // REQ-0229: no hover scale under reduced motion.
  const panelClass = still ? 'flex flex-col items-center gap-4' : 'flex flex-col items-center gap-4 hover:scale-[1.02]';

  return (
    <section className={panelClass}>
      <div
        data-orb={orbState}
        data-orb-paused={still}
        data-orb-size={ORB_SIZE}
        style={{ width: ORB_SIZE, height: ORB_SIZE }}
      >
        <ThinkingOrb state={orbState} size={ORB_SIZE} theme="dark" paused={still} aria-hidden="true" />
      </div>
      <p className="text-xs tracking-widest">{stateLine(mode)}</p>

      {micShown && (
        // REQ-0083: the press does nothing while voice is starting (the start lock).
        <button
          type="button"
          disabled={starting}
          aria-label={listening ? 'Apagar micrófono' : starting ? 'Conectando micrófono' : 'Activar micrófono'}
          aria-pressed={voiceOpen}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] disabled:opacity-50"
          onClick={starting ? undefined : () => onAction({ type: 'mic-pressed' })}
        >
          {listening ? <MicOff aria-hidden="true" size={22} /> : <Mic aria-hidden="true" size={22} />}
        </button>
      )}

      {mode === 'capture' && state.voiceError !== null && (
        <p role="alert" data-voice-error={state.voiceError.cause} className="text-center text-sm text-amber-200">
          {errorText(state.voiceError)}
        </p>
      )}

      {voiceOpen && pendingConflict !== null && (
        <div
          role="dialog"
          aria-label="Confirmar propuesta de voz"
          className="space-y-2 rounded-xl border border-white/20 p-4 text-sm"
        >
          <p>La voz propone cambiar {LABELS[pendingConflict.field]}.</p>
          <p>
            Tu dato: <span>{state.values[pendingConflict.field]}</span>
          </p>
          <p>
            Propuesta: <span>{pendingConflict.value}</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              data-choice="accept"
              className="rounded-lg bg-white px-4 py-2 text-black"
              onClick={() => onAction({ type: 'voice-proposal-decided', choice: 'accept' })}
            >
              Usar la propuesta
            </button>
            <button
              type="button"
              data-choice="keep"
              className="rounded-lg border border-white/30 px-4 py-2"
              onClick={() => onAction({ type: 'voice-proposal-decided', choice: 'keep' })}
            >
              Mantener mi dato
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
