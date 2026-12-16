/**
 * Organismo: portada. Titular «Tu teléfono es la llave» con el punto de señal de la marca y la
 * ilustración del teléfono aprobando una solicitud.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../atoms/ButtonLink';
import { Eyebrow } from '../atoms/Eyebrow';
import { PhoneApproval } from '../molecules/PhoneApproval';

export function TapHero() {
  const t = useTranslations('Home.hero');

  return (
    <section aria-labelledby="hero-title" className="overflow-hidden">
      <div className="tkp-container grid items-center gap-14 py-16 sm:py-24 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <h1
            id="hero-title"
            className="mt-5 font-display text-5xl leading-[1.02] font-bold tracking-tight text-ink sm:text-6xl lg:text-7xl"
          >
            {t('title')}
            <span
              aria-hidden="true"
              className="tkp-signal-dot ml-2 inline-block size-3 rounded-full bg-brand align-baseline sm:size-4"
            />
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{t('lead')}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <ButtonLink href="/download">{t('primaryCta')}</ButtonLink>
            <ButtonLink href="/how-it-works" variant="secondary">
              {t('secondaryCta')}
            </ButtonLink>
          </div>
        </div>
        <PhoneApproval
          texts={{
            description: t('illustration.description'),
            request: t('illustration.request'),
            from: t('illustration.from'),
            domain: t('illustration.domain'),
            verified: t('illustration.verified'),
            account: t('illustration.account'),
            approve: t('illustration.approve'),
            decline: t('illustration.decline'),
            filled: t('illustration.filled'),
          }}
        />
      </div>
    </section>
  );
}
