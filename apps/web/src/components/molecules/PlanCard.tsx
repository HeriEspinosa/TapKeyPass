/**
 * Molécula: tarjeta de un plan con su estado, precio, resumen y funciones incluidas.
 * Autor: Ing. Heri Espinosa
 *
 * Los textos llegan ya traducidos desde la página (componente de servidor), así esta molécula
 * no depende de next-intl y se puede reutilizar en la futura consola.
 */
import { Check } from 'lucide-react';
import { StatusBadge } from '../atoms/StatusBadge';
import { ButtonLink } from '../atoms/ButtonLink';

export interface PlanCardFeature {
  readonly id: string;
  readonly label: string;
  /** Límite del plan para esta función, si lo hay (p. ej. «1 navegador y 1 teléfono»). */
  readonly limit?: string;
}

interface PlanCardProps {
  readonly name: string;
  readonly summary: string;
  readonly price: string;
  readonly statusLabel: string;
  readonly available: boolean;
  readonly highlightedLabel?: string;
  readonly features: readonly PlanCardFeature[];
  readonly cta: { readonly href: string; readonly label: string };
}

export function PlanCard({
  name,
  summary,
  price,
  statusLabel,
  available,
  highlightedLabel,
  features,
  cta,
}: PlanCardProps) {
  const highlighted = highlightedLabel !== undefined;
  return (
    <article
      className={`flex h-full flex-col rounded-lg bg-panel p-6 ${highlighted ? 'border-2 border-brand' : 'border border-line'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-xl font-bold text-ink">{name}</h3>
        <StatusBadge tone={available ? 'success' : 'warning'}>{statusLabel}</StatusBadge>
        {highlighted ? <StatusBadge tone="info">{highlightedLabel}</StatusBadge> : null}
      </div>
      <p className="mt-4 font-display text-2xl font-semibold text-ink">{price}</p>
      <p className="mt-2 text-muted">{summary}</p>
      <ul className="mt-6 flex flex-1 flex-col gap-3">
        {features.map((feature) => (
          <li key={feature.id} className="flex gap-2 text-sm text-ink">
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2.5} />
            <span>
              {feature.label}
              {feature.limit ? <span className="block text-muted">{feature.limit}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <ButtonLink href={cta.href} variant={highlighted ? 'primary' : 'secondary'} className="mt-8 w-full">
        {cta.label}
      </ButtonLink>
    </article>
  );
}
