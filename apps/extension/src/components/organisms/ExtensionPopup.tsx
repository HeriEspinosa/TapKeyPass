/**
 * Organismo principal del Popup de la extensión Manifest V3 TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Orquesta: emparejamiento QR PQ-E2EE, detección/resaltado de campos de la pestaña activa,
 * alerta anti-phishing, configuración del servidor Relay y cambio de idioma ES/EN.
 * Fase 5: oferta «Acceso nuevo» para guardar en el teléfono y activación por sitio.
 */

import {
  Crosshair,
  Eraser,
  Globe,
  KeyRound,
  QrCode,
  Smartphone,
  Unlink,
} from 'lucide-react';
import { DEFAULT_KEM_SUITE, KEM_SUITE_DESCRIPTORS, PROJECT } from '@tapkeypass/shared-types';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_RELAY_URL } from '../../common/build-flags.js';
import { usePopupStore } from '../../common/popup-store.js';
import type { ExtensionPublicState } from '../../core/internal-messages.js';
import { ActionButton } from '../atoms/ActionButton.js';
import { BrandMark } from '../atoms/BrandMark.js';
import { StatusBadge } from '../atoms/StatusBadge.js';
import { PhishingWarningCard } from '../molecules/PhishingWarningCard.js';
import { QrPairingCard } from '../molecules/QrPairingCard.js';
import { SaveOfferCard } from '../molecules/SaveOfferCard.js';
import { PasskeyCard } from '../molecules/PasskeyCard.js';
import { SiteAccessCard } from '../molecules/SiteAccessCard.js';
import { TrustCard } from '../molecules/TrustCard.js';

export const ExtensionPopup: React.FC = () => {
  const { t, i18n } = useTranslation();
  const {
    state,
    busy,
    error,
    hydrate,
    startPairing,
    unpair,
    updateRelayUrl,
    detectAndPrepareTab,
    clearHighlights,
    resolvePhishingAlert,
    resolveSaveOffer,
    siteAccess,
    loadSiteAccess,
    setSiteAccess,
    passkeysEnabled,
    loadPasskeys,
    setPasskeysEnabled,
    applyPushedState,
  } = usePopupStore();

  const [relayDraft, setRelayDraft] = useState<string>(DEFAULT_RELAY_URL);

  useEffect(() => {
    void hydrate();
    void loadSiteAccess();
    void loadPasskeys();

    const listener = (message: unknown): void => {
      if (
        typeof message === 'object' &&
        message !== null &&
        'type' in message &&
        (message as { type: unknown }).type === 'STATE_UPDATED' &&
        'state' in message
      ) {
        applyPushedState((message as { state: ExtensionPublicState }).state);
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, [hydrate, loadSiteAccess, loadPasskeys, applyPushedState]);

  useEffect(() => {
    if (state?.relayUrl) {
      setRelayDraft(state.relayUrl);
    }
  }, [state?.relayUrl]);

  const toggleLanguage = useCallback(() => {
    const nextLang = i18n.language === 'es' ? 'en' : 'es';
    void i18n.changeLanguage(nextLang);
  }, [i18n]);

  const handleSaveRelay = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      void updateRelayUrl(relayDraft.trim());
    },
    [relayDraft, updateRelayUrl],
  );

  const status = state?.status ?? 'disconnected';
  const suiteName = KEM_SUITE_DESCRIPTORS[state?.pairedSuite ?? DEFAULT_KEM_SUITE].displayName;

  return (
    <div className="flex min-h-[480px] flex-col gap-4 bg-surface p-4 text-ink">
      <header className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-panel ring-1 ring-line">
            <BrandMark className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-display text-base font-bold tracking-tight">{t('appTitle')}</h1>
            <p className="text-[11px] text-muted">{t('subtitle', { suite: suiteName })}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            aria-label="Cambiar idioma / Switch language"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2 py-1 text-xs font-semibold text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{i18n.language.toUpperCase()}</span>
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-3.5">
        <div className="flex items-center justify-between rounded-xl border border-line bg-panel px-3 py-2.5">
          <StatusBadge status={status} label={t(`status.${status}`)} />
          {state?.pairedDeviceLabel ? (
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Smartphone className="h-3.5 w-3.5 text-brand-ink" aria-hidden="true" />
              <span className="max-w-[140px] truncate font-medium text-ink">
                {state.pairedDeviceLabel}
              </span>
            </div>
          ) : null}
        </div>

        {state?.pendingPhishingAlert ? (
          <PhishingWarningCard
            alert={state.pendingPhishingAlert}
            busy={busy}
            onDecision={(decision) => {
              if (state.pendingPhishingAlert) {
                void resolvePhishingAlert(state.pendingPhishingAlert.alertId, decision);
              }
            }}
          />
        ) : null}

        {state?.pendingSaveOffer ? (
          <SaveOfferCard
            offer={state.pendingSaveOffer}
            busy={busy}
            onDecision={(decision) => {
              if (state.pendingSaveOffer) {
                void resolveSaveOffer(state.pendingSaveOffer.captureId, decision);
              }
            }}
          />
        ) : null}

        {/* Botón principal de detección y resaltado de campos de la pestaña activa */}
        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-3.5">
          <ActionButton
            variant="primary"
            fullWidth
            disabled={busy}
            onClick={() => void detectAndPrepareTab()}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            <span>{t('actions.detectFields')}</span>
          </ActionButton>

          {state?.lastPreparedTab ? (
            <div className="mt-1 flex flex-col gap-2 rounded-xl bg-panel-elevated p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-brand-ink">{t('labels.activePage')}</span>
                <span className="truncate font-mono text-[11px] text-ink">
                  {state.lastPreparedTab.hostname}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {state.lastPreparedTab.fields.hasUsernameField ? (
                  <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-ink">
                    {t('labels.usernameField')}
                  </span>
                ) : null}
                {state.lastPreparedTab.fields.hasPasswordField ? (
                  <span className="rounded-md bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info-ink">
                    {t('labels.passwordField')}
                  </span>
                ) : null}
                {state.lastPreparedTab.fields.isRegistrationForm ? (
                  <span className="rounded-md bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-ink">
                    {t('labels.registrationBadge')}
                  </span>
                ) : null}
                {state.lastPreparedTab.fields.hasOtpField ? (
                  <span className="rounded-md bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info-ink">
                    {t('labels.otpField')}
                  </span>
                ) : null}
                {state.lastPreparedTab.fields.shadowDomUsed ? (
                  <span className="rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-ink">
                    {t('labels.shadowDomBadge')}
                  </span>
                ) : null}
              </div>

              <ActionButton
                variant="ghost"
                fullWidth
                disabled={busy}
                onClick={() => void clearHighlights()}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('actions.clearHighlights')}</span>
              </ActionButton>
            </div>
          ) : null}
        </section>

        {/* Código de seguridad del vínculo (pendiente de confirmar o ya confirmado) */}
        {state && state.trustStatus !== 'none' && state.safetyCode ? (
          <TrustCard
            trustStatus={state.trustStatus}
            safetyCode={state.safetyCode}
            deviceLabel={state.pairedDeviceLabel}
          />
        ) : null}

        {/* Flujo de vinculación QR o estado de sesión emparejada */}
        {state?.qrUri && state.qrExpiresAt ? (
          <QrPairingCard
            qrUri={state.qrUri}
            expiresAt={state.qrExpiresAt}
            busy={busy}
            onRegenerate={() => void startPairing(relayDraft.trim())}
          />
        ) : status === 'paired' ? (
          <section className="flex flex-col gap-2.5 rounded-2xl border border-success bg-panel p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-success-ink">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{t('labels.pairedWith')}</span>
              </span>
              <span className={state?.peerOnline ? 'text-success-ink' : 'text-warning-ink'}>
                {state?.peerOnline ? t('labels.online') : t('labels.offline')}
              </span>
            </div>

            <ActionButton
              variant="secondary"
              fullWidth
              disabled={busy}
              onClick={() => void unpair()}
            >
              <Unlink className="h-4 w-4" aria-hidden="true" />
              <span>
                {state?.trustStatus === 'trusted' ? t('actions.forgetDevice') : t('actions.disconnect')}
              </span>
            </ActionButton>
          </section>
        ) : state?.trustStatus === 'trusted' ? (
          <section className="flex flex-col gap-2.5 rounded-2xl border border-line bg-panel p-3.5">
            <p className="text-xs text-muted" aria-live="polite">
              {t('labels.reconnecting', { device: state.pairedDeviceLabel ?? '—' })}
            </p>
            <ActionButton variant="secondary" fullWidth disabled={busy} onClick={() => void unpair()}>
              <Unlink className="h-4 w-4" aria-hidden="true" />
              <span>{t('actions.forgetDevice')}</span>
            </ActionButton>
            <ActionButton
              variant="ghost"
              fullWidth
              disabled={busy}
              onClick={() => void startPairing(relayDraft.trim())}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>{t('actions.pairOtherPhone')}</span>
            </ActionButton>
          </section>
        ) : (
          <ActionButton
            variant="secondary"
            fullWidth
            disabled={busy}
            onClick={() => void startPairing(relayDraft.trim())}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>{t('actions.pairMobile')}</span>
          </ActionButton>
        )}

        {siteAccess ? (
          <SiteAccessCard site={siteAccess} busy={busy} onToggle={(enabled) => void setSiteAccess(enabled)} />
        ) : null}

        {passkeysEnabled !== null ? (
          <PasskeyCard enabled={passkeysEnabled} busy={busy} onToggle={(enabled) => void setPasskeysEnabled(enabled)} />
        ) : null}

        {/* Configuración del Relay */}
        <form
          onSubmit={handleSaveRelay}
          className="flex flex-col gap-1.5 rounded-xl border border-line bg-panel p-3"
        >
          <label htmlFor="relay-url-input" className="text-[11px] font-semibold text-muted">
            {t('labels.relayEndpoint')}
          </label>
          <div className="flex gap-2">
            <input
              id="relay-url-input"
              type="url"
              value={relayDraft}
              onChange={(e) => setRelayDraft(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus-visible:outline-2 focus-visible:outline-focus"
            />
            <ActionButton type="submit" variant="ghost" disabled={busy}>
              {t('actions.saveRelay')}
            </ActionButton>
          </div>
        </form>

        {error ? (
          <p role="alert" className="rounded-xl border border-danger bg-danger-soft p-2.5 text-xs text-danger-ink">
            {t(`errors.${error}`)}
          </p>
        ) : state?.lastEvent ? (
          <p className="rounded-xl border border-line bg-panel px-3 py-2 text-xs text-muted">
            {t(`events.${state.lastEvent.code}`, { ...state.lastEvent.params })}
          </p>
        ) : null}
      </main>

      <footer className="border-t border-line pt-2 text-center text-[10px] text-muted">
        TapKeyPass v1.0 · Ing. Heri Espinosa · {t('footer.license')} ·{' '}
        {/* Licencia AGPL: quien instala la extensión puede obtener su código fuente. */}
        <a href={PROJECT.SOURCE_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline">
          {t('footer.source')}
        </a>
      </footer>
    </div>
  );
};
