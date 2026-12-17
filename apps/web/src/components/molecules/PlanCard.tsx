/**
 * Molécula: tarjeta de un plan con su estado, precio, resumen y funciones incluidas.
 * Autor: Ing. Heri Espinosa
 *
 * Los textos llegan ya traducidos desde la página (componente de servidor), así esta molécula
 * no depende de next-intl.
 *
 * Fase 8: con precios configurados, `priceLines` lista cada opción (mensual, anual, pago único) y
 * `purchases` sustituye a la llamada a la acción por los botones de la página de pago del
 * proveedor (uno por opción con enlace).
 */
import { Check } from 'lucide-react';
import { StatusBadge } from '../atoms/StatusBadge';
import { ButtonLink } from '../atoms/ButtonLink';

export interface PlanCardPurchase {
  readonly href: string;
  readonly label: string;
  readonly ariaLabel: string;
}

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
  /** Opciones de precio adicionales bajo el precio principal. */
  readonly priceLines?: readonly string[];
  /** Botones de compra (enlaces de pago del proveedor). */
  readonly purchases?: readonly PlanCardPurchase[];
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
  priceLines = [],
  purchases = [],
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
      {priceLines.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-0.5 text-sm text-muted">
          {priceLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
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
      {purchases.length > 0 ? (
        <div className="mt-8 flex flex-col gap-3">
          {purchases.map((purchase, index) => (
            <ButtonLink
              key={purchase.href}
              href={purchase.href}
              ariaLabel={purchase.ariaLabel}
              variant={highlighted && index === 0 ? 'primary' : 'secondary'}
              className="w-full"
            >
              {purchase.label}
            </ButtonLink>
          ))}
        </div>
      ) : (
        <ButtonLink href={cta.href} variant={highlighted ? 'primary' : 'secondary'} className="mt-8 w-full">
          {cta.label}
        </ButtonLink>
      )}
    </article>
  );
}
