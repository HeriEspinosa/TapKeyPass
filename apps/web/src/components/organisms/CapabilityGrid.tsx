/**
 * Organismo: capacidades del producto en una rejilla de tres columnas.
 * Autor: Ing. Heri Espinosa
 */
import {
  Activity,
  Globe,
  KeyRound,
  Layers,
  type LucideIcon,
  PenLine,
  Smartphone,
  Timer,
  Undo2,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CAPABILITY_IDS, type CapabilityId } from '../../core/features';
import { KeyEdge } from '../atoms/KeyEdge';
import { FeatureTile } from '../molecules/FeatureTile';
import { SectionHeading } from '../molecules/SectionHeading';

const ICONS: Record<CapabilityId, LucideIcon> = {
  oneTapFill: Smartphone,
  phishingCheck: Globe,
  totp: Timer,
  passkeys: KeyRound,
  saveLogins: PenLine,
  workspaces: Layers,
  health: Activity,
  sharing: Users,
  recovery: Undo2,
};

export function CapabilityGrid() {
  const t = useTranslations('Home.capabilities');

  return (
    <section aria-labelledby="capabilities-title">
      <KeyEdge className="fill-panel-elevated" />
      <div className="bg-panel-elevated">
        <div className="tkp-container py-16 sm:py-20">
          <SectionHeading id="capabilities-title" eyebrow={t('eyebrow')} title={t('title')} />
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITY_IDS.map((id) => (
              <li key={id}>
                <FeatureTile icon={ICONS[id]} title={t(`items.${id}.title`)} body={t(`items.${id}.body`)} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
