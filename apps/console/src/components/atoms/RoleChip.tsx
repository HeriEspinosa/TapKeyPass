/**
 * Átomo: etiqueta del rol de consola (administración o auditoría) junto al nombre de la organización.
 * Autor: Ing. Heri Espinosa
 */
import type { ConsoleRole } from '@tapkeypass/shared-types';
import { useTranslations } from 'next-intl';

export function RoleChip({ role }: { readonly role: ConsoleRole }) {
  const t = useTranslations('Common.consoleRoles');
  const tone = role === 'admin' ? 'bg-brand-soft text-brand-ink' : 'bg-info-soft text-info-ink';
  return <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${tone}`}>{t(role)}</span>;
}
