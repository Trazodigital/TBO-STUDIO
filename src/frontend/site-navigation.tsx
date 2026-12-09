// @unit[site-navigation] @sdoc[REQ-0228] @sdoc[REQ-0234] @sdoc[REQ-0235] @sdoc[REQ-0236] @sdoc[REQ-0237]
// @sdoc[REQ-0238] @sdoc[REQ-0239] @sdoc[REQ-0240] @sdoc[REQ-0242] @sdoc[REQ-0243] @sdoc[REQ-0255] @sdoc[REQ-0257]
// Renders the navbar and the full-screen menu and turns their links, MENU, the hamburger, Cerrar and Escape
// into navigation actions (docs/design/frontend.md, site-navigation). Presentational; every text is React text.
//
// Assumptions (coder): "from 1024 px" is Tailwind's lg breakpoint; the navbar is `absolute`, so it sits at the
// top of #inicio and leaves the screen with the page (REQ-0238); the focus rules of D25 and ADR-0018 need a DOM
// and are left to the browser-level checks: this unit gives Cerrar and the dialog the attributes they need
// (role, aria-modal) and Escape is the pure rule `escapeAction`, which landing-page wires to the document.
import { Menu } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactElement } from 'react';
import type { NavAction, SectionId } from './landing-page';

export interface EntranceTiming {
  delayMs: number;
  durationMs: number;
}

const ENTRANCE_START_MS = 150 + 100; // D26: 150 ms after mount plus 100 ms for the first item
const ENTRANCE_STEP_MS = 80;
const ENTRANCE_DURATION_MS = 600;
const ITEM_COUNT = 6;

/** The entrance of item `index` (0..5) after mount; an index outside 0..5 is refused with a RangeError. */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the rule with SiteNavigation
export function entranceTiming(index: number, reducedMotion: boolean): EntranceTiming {
  if (!Number.isInteger(index) || index < 0 || index >= ITEM_COUNT) {
    throw new RangeError(`navbar item ${index} is outside 0..${ITEM_COUNT - 1}`);
  }
  // REQ-0228: with reduced motion every item is there at once.
  if (reducedMotion) return { delayMs: 0, durationMs: 0 };
  return { delayMs: ENTRANCE_START_MS + ENTRANCE_STEP_MS * index, durationMs: ENTRANCE_DURATION_MS };
}

/** The action a key press asks for: Escape closes an open menu, nothing else does anything (REQ-0242). */
// eslint-disable-next-line react-refresh/only-export-components -- the unit's signature (verification plan, frontend) exports the rule with SiteNavigation
export function escapeAction(menuOpen: boolean, key: string): NavAction | null {
  return menuOpen && key === 'Escape' ? { type: 'menu-close' } : null;
}

const LINKS: readonly { label: string; section: SectionId }[] = [
  { label: 'INICIO', section: 'inicio' },
  { label: 'FORMULARIO & VOZ', section: 'captura' },
  { label: 'VENTAJAS', section: 'ventajas' },
  { label: 'PREGUNTAS', section: 'preguntas' },
];

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] rounded-sm';

/** The staggered entrance of an item: a fade from 12 px above; nothing at all with reduced motion. */
function entrance(index: number, still: boolean) {
  if (still) return undefined;
  const { delayMs, durationMs } = entranceTiming(index, false);
  return { animation: `nav-item-in ${durationMs}ms ease-out ${delayMs}ms both` };
}

export interface SiteNavigationProps {
  readonly menuOpen: boolean;
  readonly still: boolean;
  readonly onAction: (action: NavAction) => void;
}

/** D25: Tab stays inside the open menu. */
function keepTabInside(event: KeyboardEvent, dialog: HTMLElement | null): void {
  const focusable = dialog?.querySelectorAll<HTMLElement>('a[href], button');
  const first = focusable?.[0];
  const last = focusable?.[focusable.length - 1];
  if (dialog === null || first === undefined || last === undefined) return;
  const active = document.activeElement;
  if (!dialog.contains(active) || (event.shiftKey && active === first)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function SiteNavigation({ menuOpen, still, onAction }: SiteNavigationProps): ReactElement {
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  /** The MENU or hamburger button that opened the menu, which gets the focus back (D25). */
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const opened = opener.current;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      const action = escapeAction(true, event.key);
      if (action !== null) onAction(action);
      else if (event.key === 'Tab') keepTabInside(event, dialog.current);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Cerrar and Escape give the focus back to the opener; a link that moved it to its section keeps it there.
      if (document.activeElement === null || document.activeElement === document.body) opened?.focus();
    };
  }, [menuOpen, onAction]);

  const goTo = (section: SectionId) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault(); // page-scroller moves the page, not the browser's own jump (REQ-0235)
    onAction({ type: 'go', section });
  };
  const openMenu = (event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    onAction({ type: 'menu-open' });
  };
  return (
    <>
      {/* The keyframes of the entrance; with reduced motion no item uses them (REQ-0228). */}
      {!still && (
        <style>{`@keyframes nav-item-in { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }`}</style>
      )}
      <nav aria-label="Principal" className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-6">
        <a
          href="#inicio"
          className={`text-lg font-semibold tracking-widest ${FOCUS}`}
          style={entrance(0, still)}
          onClick={goTo('inicio')}
        >
          TBO STUDIO
        </a>
        {/* From 1024 px (lg): the four links and MENU. */}
        {LINKS.map(({ label, section }, index) => (
          <a
            key={section}
            href={`#${section}`}
            className={`hidden text-sm tracking-widest lg:inline-block ${FOCUS}`}
            style={entrance(index + 1, still)}
            onClick={goTo(section)}
          >
            {label}
          </a>
        ))}
        <button
          type="button"
          className={`hidden text-sm tracking-widest lg:inline-block ${FOCUS}`}
          style={entrance(5, still)}
          onClick={openMenu}
        >
          MENU
        </button>
        {/* Below 1024 px: only the brand and the hamburger. */}
        <button
          type="button"
          data-nav="hamburger"
          aria-label="Abrir el menú"
          className={`lg:hidden ${FOCUS}`}
          onClick={openMenu}
        >
          <Menu aria-hidden="true" size={24} />
        </button>
      </nav>

      {menuOpen && (
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label="Menú"
          className="fixed inset-0 z-50 flex flex-col px-6 py-6"
          style={{ backgroundColor: '#0D1722' }}
        >
          <div className="flex items-center justify-between">
            <a href="#inicio" className={`text-lg font-semibold tracking-widest ${FOCUS}`} onClick={goTo('inicio')}>
              TBO STUDIO
            </a>
            <button
              ref={closeButton}
              type="button"
              className={`text-sm tracking-widest ${FOCUS}`}
              onClick={() => onAction({ type: 'menu-close' })}
            >
              Cerrar
            </button>
          </div>
          <ul className="flex flex-1 flex-col items-center justify-center gap-8">
            {LINKS.map(({ label, section }, index) => (
              <li key={section} style={entrance(index + 1, still)}>
                <a href={`#${section}`} className={`text-3xl tracking-widest ${FOCUS}`} onClick={goTo(section)}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
