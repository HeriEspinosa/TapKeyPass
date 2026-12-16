/**
 * «Preguntas frecuentes» por categorías, con datos estructurados FAQPage.
 * Autor: Ing. Heri Espinosa
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../common/i18n/locale';
import { faqPageJsonLd } from '../../../common/seo/json-ld';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { FAQ_CATEGORIES, FAQ_CATEGORY_IDS, FAQ_ITEM_IDS } from '../../../core/faq';
import { ButtonLink } from '../../../components/atoms/ButtonLink';
import { JsonLd } from '../../../components/atoms/JsonLd';
import { FaqItem } from '../../../components/molecules/FaqItem';
import { SectionHeading } from '../../../components/molecules/SectionHeading';

export async function generateMetadata({ params }: PageProps<'/[locale]/faq'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'faq');
}

export default async function FaqPage({ params }: PageProps<'/[locale]/faq'>) {
  const locale = await resolveLocale(params);
  const t = await getTranslations('Faq');

  const entries = FAQ_ITEM_IDS.map((id) => ({
    question: t(`items.${id}.question`),
    answer: t(`items.${id}.answer`),
  }));

  return (
    <>
      <JsonLd data={faqPageJsonLd(entries, locale)} />
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
      </div>

      <div className="tkp-container grid gap-14 pb-16">
        {FAQ_CATEGORY_IDS.map((categoryId) => (
          <section key={categoryId} aria-labelledby={`faq-${categoryId}`} className="grid gap-4 md:grid-cols-[1fr_2.5fr]">
            <h2 id={`faq-${categoryId}`} className="font-display text-2xl font-bold text-ink">
              {t(`categories.${categoryId}`)}
            </h2>
            <div className="border-t border-line">
              {FAQ_CATEGORIES[categoryId].map((itemId) => (
                <FaqItem key={itemId} question={t(`items.${itemId}.question`)} answer={t(`items.${itemId}.answer`)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <section aria-labelledby="faq-more" className="tkp-container pb-20">
        <div className="rounded-lg border border-line bg-panel p-8">
          <h2 id="faq-more" className="font-display text-2xl font-bold text-ink">
            {t('more.title')}
          </h2>
          <p className="mt-2 text-muted">{t('more.body')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="/security">{t('more.security')}</ButtonLink>
            <ButtonLink href="/roadmap" variant="secondary">
              {t('more.roadmap')}
            </ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
