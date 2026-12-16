'use client';

/**
 * Organismo (cliente): pestañas accesibles según el patrón WAI-ARIA «Tabs».
 * Autor: Ing. Heri Espinosa
 *
 * - Flechas izquierda/derecha cambian de pestaña (con vuelta al principio), Inicio y Fin saltan
 *   a la primera y a la última.
 * - Solo la pestaña activa entra en el orden de tabulación (`tabIndex` itinerante).
 * - Los paneles llegan ya renderizados desde el servidor; aquí solo se muestra u oculta cada uno.
 * Sustituye a las Tabs de MUI (decisión de la Fase 6).
 */
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';

export interface FlowTab {
  readonly id: string;
  readonly label: string;
  readonly panel: ReactNode;
}

interface FlowTabsProps {
  readonly label: string;
  readonly tabs: readonly FlowTab[];
}

export function FlowTabs({ label, tabs }: FlowTabsProps) {
  const [selected, setSelected] = useState(0);
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectAndFocus = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const targets: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    selectAndFocus(target);
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-x-2 border-b border-line">
        {tabs.map((tab, index) => {
          const isSelected = index === selected;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelected(index)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`-mb-px min-h-11 border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
                isSelected ? 'border-brand text-brand-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          id={`${baseId}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={index !== selected}
          tabIndex={0}
          className="rounded-md pt-8"
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
