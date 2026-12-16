/**
 * Átomo: enlace con aspecto de botón (llamadas a la acción).
 * Autor: Ing. Heri Espinosa
 *
 * - Rutas internas: usa el `Link` de next-intl, que añade el idioma actual.
 * - Enlaces externos (`https:` o `mailto:`): `<a>` normal; los `https:` abren en la misma
 *   pestaña y llevan `rel="noopener noreferrer"`.
 * Altura mínima de 44 px (objetivo táctil de la marca).
 */
import type { ReactNode } from 'react';
import { Link } from '../../common/i18n/navigation';

export type ButtonVariant = 'primary' | 'secondary';

const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-center font-semibold transition-colors';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover',
  secondary: 'border border-line bg-panel text-ink hover:border-brand hover:text-brand-ink',
};

interface ButtonLinkProps {
  readonly href: string;
  readonly variant?: ButtonVariant;
  readonly children: ReactNode;
  readonly className?: string;
}

function isExternal(href: string): boolean {
  return href.startsWith('https://') || href.startsWith('mailto:');
}

export function ButtonLink({ href, variant = 'primary', children, className }: ButtonLinkProps) {
  const classes = [BASE, VARIANTS[variant], className].filter(Boolean).join(' ');
  if (isExternal(href)) {
    return (
      <a href={href} className={classes} rel={href.startsWith('https://') ? 'noopener noreferrer' : undefined}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes}>
      {children}
    </Link>
  );
}
