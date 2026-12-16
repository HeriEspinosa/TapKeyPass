/**
 * Molécula: icono + título + texto. Panel plano con borde: sin degradados (regla de marca).
 * Autor: Ing. Heri Espinosa
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface FeatureTileProps {
  readonly icon?: LucideIcon;
  readonly title: ReactNode;
  readonly body: ReactNode;
  readonly aside?: ReactNode;
}

export function FeatureTile({ icon: Icon, title, body, aside }: FeatureTileProps) {
  return (
    <div className="flex h-full flex-col rounded-lg border border-line bg-panel p-6">
      <div className="flex items-start justify-between gap-3">
        {Icon ? (
          <span className="inline-flex size-10 items-center justify-center rounded-md bg-brand-soft text-brand-ink">
            <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </span>
        ) : null}
        {aside}
      </div>
      <h3 className={`${Icon ? 'mt-4' : ''} font-display text-lg font-semibold text-ink`}>{title}</h3>
      <p className="mt-2 leading-relaxed text-muted">{body}</p>
    </div>
  );
}
