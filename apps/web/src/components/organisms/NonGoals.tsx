/**
 * Organismo: «Lo que TapKeyPass no hace». Cuenta la seguridad por lo que no se guarda.
 * Autor: Ing. Heri Espinosa
 */
import { CloudOff, EyeOff, type LucideIcon, Monitor, Server } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { NON_GOAL_IDS, type NonGoalId } from '../../core/features';
import { FeatureTile } from '../molecules/FeatureTile';
import { SectionHeading } from '../molecules/SectionHeading';

const ICONS: Record<NonGoalId, LucideIcon> = {
  noCloudVault: CloudOff,
  noBrowserStorage: Monitor,
  noReadableRelay: Server,
  noTracking: EyeOff,
};

export function NonGoals() {
  const t = useTranslations('Home.nonGoals');

  return (
    <section aria-labelledby="non-goals-title" className="tkp-container py-16 sm:py-24">
      <SectionHeading id="non-goals-title" eyebrow={t('eyebrow')} title={t('title')} lead={t('lead')} />
      <ul className="mt-12 grid gap-5 md:grid-cols-2">
        {NON_GOAL_IDS.map((id) => (
          <li key={id}>
            <FeatureTile icon={ICONS[id]} title={t(`items.${id}.title`)} body={t(`items.${id}.body`)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
