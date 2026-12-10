// @unit[site-footer] @sdoc[REQ-0234] @sdoc[REQ-0235] @sdoc[REQ-0255] @sdoc[REQ-0256] @sdoc[REQ-0257] @sdoc[REQ-0258]
// @sdoc[REQ-0259]
// Renders the footer: the brand, its line, the links to the four sections, the copyright and the two GitHub
// profiles, which open in another tab without access to the site's tab (docs/design/frontend.md, site-footer).
// Presentational; every text is React text, never markup (threat capture T and E).
import type { MouseEvent, ReactElement } from 'react';
import type { NavAction, SectionId } from './landing-page';

export interface SiteFooterProps {
  /** The visitor's clock's year, which landing-page passes (D27). */
  readonly year: number;
  readonly onAction: (action: NavAction) => void;
}

const SECTION_LINKS: readonly { label: string; section: SectionId }[] = [
  { label: 'INICIO', section: 'inicio' },
  { label: 'FORMULARIO & VOZ', section: 'captura' },
  { label: 'VENTAJAS', section: 'ventajas' },
  { label: 'PREGUNTAS', section: 'preguntas' },
];

/** REQ-0256: the only external links of the page. */
const PROFILES: readonly { label: string; href: string }[] = [
  { label: 'GitHub Trazodigital', href: 'https://github.com/Trazodigital' },
  { label: 'GitHub MFei8ht', href: 'https://github.com/MFei8ht' },
];

const LINK_CLASS =
  'rounded-sm text-sm tracking-widest opacity-80 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]';

export function SiteFooter({ year, onAction }: SiteFooterProps): ReactElement {
  const goTo = (section: SectionId) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault(); // page-scroller moves the page, not the browser's own jump (REQ-0235)
    onAction({ type: 'go', section });
  };
  return (
    <footer className="relative z-10 border-t border-white/10 px-6 py-12">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <p className="text-lg font-semibold tracking-widest">TBO STUDIO</p>
          <p className="text-sm opacity-80">Cuéntanos tu proyecto, por escrito o por voz.</p>
        </div>
        <nav aria-label="Secciones" className="flex flex-col gap-3">
          {SECTION_LINKS.map(({ label, section }) => (
            <a key={section} href={`#${section}`} className={LINK_CLASS} onClick={goTo(section)}>
              {label}
            </a>
          ))}
        </nav>
      </div>
      <div className="mx-auto mt-10 flex max-w-6xl flex-col gap-4 border-t border-white/10 pt-6 text-xs opacity-80 lg:flex-row lg:items-center lg:justify-between">
        <p>{`© ${year} TBO STUDIO — Trazodigital. Todos los derechos reservados.`}</p>
        <div className="flex gap-6">
          {PROFILES.map(({ label, href }) => (
            // REQ-0258: another tab, and the opened page cannot reach window.opener (threat capture T).
            <a key={href} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
              {label}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
