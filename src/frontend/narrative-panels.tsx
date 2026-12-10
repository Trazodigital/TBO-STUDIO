// @unit[narrative-panels] @sdoc[REQ-0213] @sdoc[REQ-0215] @sdoc[REQ-0218] @sdoc[REQ-0222] @sdoc[REQ-0223]
// @sdoc[REQ-0228] @sdoc[REQ-0255] @sdoc[REQ-0257]
// Renders the three full-screen narrative panels for the current panel progress — their texts, the arrow of the
// second and third, and the fade between them — and computes the look the fade gives the video
// (docs/design/frontend.md, narrative-panels, D18).
//
// Assumptions (coder): the fade intensity c is a smoothstep of the distance to the nearest hand-off, 1 at the
// hand-off and 0 at 0.07 from it; the depth is d = min(1, 1.2 x progress); zoom = 1 + 0.04c + 0.08d,
// brightness = 0.95 - 0.25d, saturation = 1.1 - 0.15d, mist = 0.65c, blur = 10c px; the text of a panel
// cross-fades with the neighbour inside the same ±0.07 window (the prototype's own curve is not available);
// only the visible panel holds its arrow, so a hidden panel has nothing to focus; a hidden panel takes no pointer
// event, so the shown one gets the press though the panels are stacked.
import { ArrowDown } from 'lucide-react';
import type { MouseEvent, ReactElement } from 'react';
import type { NavAction } from './landing-page';

export interface VideoLook {
  blurPx: number;
  zoom: number;
  brightness: number;
  saturation: number;
}

export interface NarrativeLook {
  visiblePanel: 0 | 1 | 2;
  mistOpacity: number;
  videoLook: VideoLook;
}

/** D18: the hand-offs between panels and the half-width of the fade around each. */
const HAND_OFFS: readonly [number, number] = [0.3, 0.65];
const FADE_HALF_WIDTH = 0.07;

const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** The fade intensity c: 1 on a hand-off, 0 at 0.07 from it and everywhere else. */
function fadeIntensity(progress: number): number {
  let intensity = 0;
  for (const handOff of HAND_OFFS) {
    const distance = Math.abs(progress - handOff);
    if (distance < FADE_HALF_WIDTH) intensity = Math.max(intensity, smoothstep(1 - distance / FADE_HALF_WIDTH));
  }
  return intensity;
}

/** `progress` is the fraction of the panel track, 0..1; outside it is refused with a RangeError. */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the look with NarrativePanels
export function narrativeLook(progress: number, reducedMotion: boolean): NarrativeLook {
  if (!(progress >= 0 && progress <= 1)) throw new RangeError(`panel progress ${progress} is outside 0..1`);
  // REQ-0228: with reduced motion there is no fade and no depth: no flash, blur or zoom.
  const c = reducedMotion ? 0 : fadeIntensity(progress);
  const d = reducedMotion ? 0 : Math.min(1, 1.2 * progress);
  return {
    visiblePanel: progress < HAND_OFFS[0] ? 0 : progress < HAND_OFFS[1] ? 1 : 2,
    mistOpacity: 0.65 * c,
    videoLook: {
      blurPx: 10 * c,
      zoom: 1 + 0.04 * c + 0.08 * d,
      brightness: 0.95 - 0.25 * d,
      saturation: 1.1 - 0.15 * d,
    },
  };
}

/** How far the move across hand-off `k` has gone: 0 before its window, 1 after it. */
function crossed(progress: number, k: 0 | 1): number {
  const start = HAND_OFFS[k] - FADE_HALF_WIDTH;
  return smoothstep(Math.min(1, Math.max(0, (progress - start) / (2 * FADE_HALF_WIDTH))));
}

/** The opacity of panel `index`: whole while shown, cross-fading with its neighbour around a hand-off. */
function panelOpacity(index: 0 | 1 | 2, progress: number, still: boolean, visiblePanel: number): number {
  if (still) return index === visiblePanel ? 1 : 0; // the adjacent panel shows at once (REQ-0228)
  if (index === 0) return 1 - crossed(progress, 0);
  if (index === 1) return crossed(progress, 0) * (1 - crossed(progress, 1));
  return crossed(progress, 1);
}

const PANELS: readonly { lines: readonly string[]; arrow: boolean }[] = [
  { lines: ['TBO STUDIO', 'Captura leads en tiempo real'], arrow: false },
  { lines: ['ESTA WEB AHORA ESCUCHA.'], arrow: true },
  { lines: ['LA VOZ DEL FUTURO, TRABAJANDO HOY.'], arrow: true },
];

export interface NarrativePanelsProps {
  readonly progress: number;
  readonly still: boolean;
  readonly onAction: (action: NavAction) => void;
}

export function NarrativePanels({ progress, still, onAction }: NarrativePanelsProps): ReactElement {
  const look = narrativeLook(progress, still);
  const goToInquiry = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault(); // page-scroller scrolls straight to #captura, not to a panel (REQ-0223)
    onAction({ type: 'go', section: 'captura' });
  };
  return (
    // The track is 380 % of the window high; the stage inside it stays on screen while the page scrolls through.
    <div data-panel-track="" style={{ height: '380vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <div
          data-mist=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{ backgroundColor: '#0D1722', opacity: look.mistOpacity }}
        />
        {PANELS.map((panel, index) => {
          const position = index as 0 | 1 | 2;
          const visible = position === look.visiblePanel;
          return (
            <section
              key={panel.lines[0]}
              data-panel={String(position)}
              data-visible={visible}
              aria-hidden={!visible}
              // The panels are stacked: a hidden one, though transparent, would catch the press meant for the
              // shown panel's arrow, so it takes no pointer event (REQ-0222, REQ-0223).
              className={`absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center${visible ? '' : ' pointer-events-none'}`}
              style={{ opacity: panelOpacity(position, progress, still, look.visiblePanel) }}
            >
              {panel.lines.map((line, lineIndex) =>
                lineIndex === 0 ? (
                  <h2 key={line} className="text-4xl font-semibold tracking-widest lg:text-6xl">
                    {line}
                  </h2>
                ) : (
                  <p key={line} className="text-lg opacity-80 lg:text-2xl">
                    {line}
                  </p>
                ),
              )}
              {panel.arrow && visible && (
                <a
                  href="#captura"
                  aria-label="Ir a la consulta"
                  className="absolute bottom-8 right-8 flex h-12 w-12 items-center justify-center rounded-full border border-white/30 bg-white/5 backdrop-blur-md hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                  onClick={goToInquiry}
                >
                  <ArrowDown aria-hidden="true" size={22} />
                </a>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
