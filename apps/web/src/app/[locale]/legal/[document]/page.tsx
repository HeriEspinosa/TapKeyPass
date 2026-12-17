/**
 * Documentos legales (privacidad, términos, cookies y borrado de datos) en una ruta dinámica
 * generada de forma estática. Cada documento muestra el aviso de «borrador pendiente de revisión
 * legal». «Borrar tus datos» es la página web de borrado que exige Google Play.
 * Autor: Ing. Heri Espinosa
 *
 * Las secciones se traducen en una rama por documento: así cada clave de texto se comprueba en
 * compilación (no hay combinaciones documento/sección inválidas posibles).
 */
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { resolveLocale } from '../../../../common/i18n/locale';
import { buildPageMetadata } from '../../../../common/seo/metadata';
import {
  isLegalDocumentId,
  LEGAL_DOCUMENT_IDS,
  LEGAL_LAST_UPDATED,
  LEGAL_SECTIONS,
  type LegalDocumentId,
} from '../../../../core/site-pages';

export const dynamicParams = false;

interface LegalSection {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

export function generateStaticParams(): { document: LegalDocumentId }[] {
  return LEGAL_DOCUMENT_IDS.map((document) => ({ document }));
}

async function resolveDocument(params: PageProps<'/[locale]/legal/[document]'>['params']): Promise<LegalDocumentId> {
  const { document } = await params;
  if (!isLegalDocumentId(document)) {
    notFound();
  }
  return document;
}

async function translateSections(document: LegalDocumentId): Promise<readonly LegalSection[]> {
  const t = await getTranslations('Legal.documents');
  switch (document) {
    case 'privacy':
      return LEGAL_SECTIONS.privacy.map((id) => ({
        id,
        title: t(`privacy.sections.${id}.title`),
        body: t(`privacy.sections.${id}.body`),
      }));
    case 'terms':
      return LEGAL_SECTIONS.terms.map((id) => ({
        id,
        title: t(`terms.sections.${id}.title`),
        body: t(`terms.sections.${id}.body`),
      }));
    case 'cookies':
      return LEGAL_SECTIONS.cookies.map((id) => ({
        id,
        title: t(`cookies.sections.${id}.title`),
        body: t(`cookies.sections.${id}.body`),
      }));
    case 'deletion':
      return LEGAL_SECTIONS.deletion.map((id) => ({
        id,
        title: t(`deletion.sections.${id}.title`),
        body: t(`deletion.sections.${id}.body`),
      }));
  }
}

export async function generateMetadata({ params }: PageProps<'/[locale]/legal/[document]'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return buildPageMetadata(locale, await resolveDocument(params));
}

export default async function LegalPage({ params }: PageProps<'/[locale]/legal/[document]'>) {
  await resolveLocale(params);
  const document = await resolveDocument(params);
  const t = await getTranslations('Legal');
  const tCommon = await getTranslations('Common');
  const format = await getFormatter();
  const lastUpdated = format.dateTime(new Date(`${LEGAL_LAST_UPDATED}T12:00:00Z`), { dateStyle: 'long' });
  const sections = await translateSections(document);

  return (
    <article className="tkp-container max-w-3xl py-16 sm:py-20">
      <h1 className="font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl">
        {t(`documents.${document}.title`)}
      </h1>
      <p className="mt-4 font-mono text-sm text-muted">{t('lastUpdated', { date: lastUpdated })}</p>
      <p role="note" className="mt-6 rounded-md bg-warning-soft p-4 text-warning-ink">
        {tCommon('draftNotice')}
      </p>
      <p className="mt-8 text-lg leading-relaxed text-ink">{t(`documents.${document}.intro`)}</p>
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`legal-${section.id}`} className="mt-10">
          <h2 id={`legal-${section.id}`} className="font-display text-2xl font-semibold text-ink">
            {section.title}
          </h2>
          <p className="mt-3 leading-relaxed text-muted">{section.body}</p>
        </section>
      ))}
    </article>
  );
}
