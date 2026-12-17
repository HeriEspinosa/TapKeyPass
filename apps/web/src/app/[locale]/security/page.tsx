/**
 * «Seguridad»: el modelo de seguridad en una página (whitepaper en línea, imprimible a PDF).
 * Autor: Ing. Heri Espinosa
 *
 * Secciones: dónde vive cada dato, capas, parámetros (leídos de las constantes del código), qué
 * ve el relay, afirmaciones verificables con evidencia, límites conocidos y (Fase 8) cómo
 * reportar una vulnerabilidad.
 */
import { CRYPTO_ALGORITHMS, DEVICE_IDENTITY, KEM_SUITES, MAILBOX, PROJECT } from '@tapkeypass/shared-types';
import { CircleDot, Eye, Globe, KeyRound, Layers, type LucideIcon, Mail, Minus, PenLine, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { siteConfig } from '../../../common/config/site';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { CLAIMS } from '../../../core/claims';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { PrintButton } from '../../../components/atoms/PrintButton';
import { ClaimCard } from '../../../components/molecules/ClaimCard';
import { FeatureTile } from '../../../components/molecules/FeatureTile';
import { SectionHeading } from '../../../components/molecules/SectionHeading';
import { ButtonLink } from '../../../components/atoms/ButtonLink';
import { DataResidencyTable } from '../../../components/organisms/DataResidencyTable';

const LAYERS: readonly { id: 'channel' | 'identity' | 'vault' | 'mailbox' | 'passkeys' | 'phishing'; icon: LucideIcon }[] = [
  { id: 'channel', icon: Smartphone },
  { id: 'identity', icon: PenLine },
  { id: 'vault', icon: Layers },
  { id: 'mailbox', icon: Mail },
  { id: 'passkeys', icon: KeyRound },
  { id: 'phishing', icon: Globe },
];

const RELAY_SEES = ['deviceIds', 'publicKeys', 'envelopes', 'network', 'pushToken'] as const;
const RELAY_NEVER = ['secrets', 'vault', 'domains', 'keys'] as const;
const LIMITS = ['audit', 'stores', 'metadata', 'passkeys', 'phone'] as const;
const DAY_MS = 86_400_000;

export async function generateMetadata({ params }: PageProps<'/[locale]/security'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'security');
}

export default async function SecurityPage({ params }: PageProps<'/[locale]/security'>) {
  await resolveLocale(params);
  const t = await getTranslations('Security');
  const tCommon = await getTranslations('Common');

  const parameters = [
    { id: 'kem', value: KEM_SUITES.HYBRID_1024 },
    { id: 'signature', value: DEVICE_IDENTITY.SIGNATURE_SUITE },
    { id: 'aead', value: CRYPTO_ALGORITHMS.AEAD_PRIMARY },
    { id: 'kdf', value: CRYPTO_ALGORITHMS.KDF_VAULT },
    { id: 'mailboxTtl', value: t('parameters.days', { days: MAILBOX.ITEM_TTL_MS / DAY_MS }) },
  ] as const;

  return (
    <>
      <div className="tkp-container flex flex-col gap-8 py-16 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
        <PrintButton label={t('print')} />
      </div>

      <section aria-labelledby="residency-title">
        <KeyEdge />
        <div className="bg-panel">
          <div className="tkp-container py-16">
            <SectionHeading id="residency-title" title={t('residency.title')} lead={t('residency.lead')} />
            <div className="mt-10">
              <DataResidencyTable />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="layers-title" className="tkp-container py-16 sm:py-20">
        <SectionHeading id="layers-title" title={t('layers.title')} />
        <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {LAYERS.map((layer) => (
            <li key={layer.id}>
              <FeatureTile
                icon={layer.icon}
                title={t(`layers.items.${layer.id}.title`)}
                body={t(`layers.items.${layer.id}.body`)}
              />
            </li>
          ))}
        </ul>

        <h3 className="mt-16 font-display text-2xl font-semibold text-ink">{t('parameters.title')}</h3>
        <p className="mt-2 text-muted">{t('parameters.lead')}</p>
        <dl className="mt-6 divide-y divide-line border-y border-line">
          {parameters.map((parameter) => (
            <div key={parameter.id} className="grid gap-1 py-4 sm:grid-cols-[1fr_1.5fr] sm:gap-6">
              <dt className="text-muted">{t(`parameters.items.${parameter.id}`)}</dt>
              <dd className="font-mono text-sm break-all text-ink">{parameter.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="relay-title">
        <KeyEdge className="fill-panel-elevated" />
        <div className="bg-panel-elevated">
          <div className="tkp-container py-16">
            <SectionHeading id="relay-title" title={t('relaySees.title')} lead={t('relaySees.lead')} />
            <div className="mt-10 grid gap-8 md:grid-cols-2">
              <div className="rounded-lg border border-line bg-panel p-6">
                <h3 className="font-display text-lg font-semibold text-ink">{t('relaySees.seesTitle')}</h3>
                <ul className="mt-4 flex flex-col gap-3">
                  {RELAY_SEES.map((id) => (
                    <li key={id} className="flex gap-3 text-ink">
                      <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={2} />
                      {t(`relaySees.sees.${id}`)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-line bg-panel p-6">
                <h3 className="font-display text-lg font-semibold text-ink">{t('relaySees.neverTitle')}</h3>
                <ul className="mt-4 flex flex-col gap-3">
                  {RELAY_NEVER.map((id) => (
                    <li key={id} className="flex gap-3 text-ink">
                      <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2.5} />
                      {t(`relaySees.never.${id}`)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="claims-title" className="tkp-container py-16 sm:py-20">
        <SectionHeading id="claims-title" title={t('claims.title')} lead={t('claims.lead')} />
        <ul className="mt-10 grid gap-5 md:grid-cols-2">
          {CLAIMS.map((claim) => (
            <li key={claim.id}>
              <ClaimCard
                title={t(`claims.items.${claim.id}.title`)}
                body={t(`claims.items.${claim.id}.body`)}
                evidenceLabel={tCommon('evidence')}
                evidence={claim.evidence}
                sourceUrl={siteConfig.sourceUrl}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="limits-title" className="tkp-container pb-20">
        <SectionHeading id="limits-title" title={t('limits.title')} lead={t('limits.lead')} />
        <ul className="mt-10 divide-y divide-line border-y border-line">
          {LIMITS.map((id) => (
            <li key={id} className="grid gap-2 py-5 sm:grid-cols-[1fr_2fr] sm:gap-6">
              <h3 className="flex items-start gap-2 font-display font-semibold text-ink">
                <CircleDot aria-hidden="true" className="mt-1 size-4 shrink-0 text-brand-ink" strokeWidth={2} />
                {t(`limits.items.${id}.title`)}
              </h3>
              <p className="leading-relaxed text-muted">{t(`limits.items.${id}.body`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="report-title" className="tkp-container pb-20">
        <SectionHeading
          id="report-title"
          title={t('report.title')}
          lead={t('report.lead', { min: PROJECT.SECURITY_RESPONSE_HOURS.MIN, max: PROJECT.SECURITY_RESPONSE_HOURS.MAX })}
        />
        <p className="mt-6 max-w-3xl leading-relaxed text-muted">{t('report.body')}</p>
        <div className="mt-8 flex flex-wrap gap-4">
          <ButtonLink href={`mailto:${PROJECT.SECURITY_CONTACT_EMAIL}`}>{t('report.email', { email: PROJECT.SECURITY_CONTACT_EMAIL })}</ButtonLink>
          <ButtonLink href={`${siteConfig.sourceUrl}/blob/main/SECURITY.md`} variant="secondary">
            {t('report.policy')}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
