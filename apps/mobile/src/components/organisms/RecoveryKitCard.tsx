/**
 * Organismo: kit de recuperación de 24 palabras y avisos push (pestaña Sincronía).
 * Autor: Ing. Heri Espinosa
 *
 * Flujo del kit (tres pasos):
 * 1. Elegir idioma de las palabras y generar el código.
 * 2. Ver las 24 palabras numeradas para anotarlas en papel (las capturas ya están bloqueadas).
 * 3. Confirmar tres palabras al azar; solo entonces se sube el respaldo cifrado al relay.
 * Las palabras viven solo en el estado de este componente y se borran al terminar o salir.
 */

import { randomBytes } from '@tapkeypass/shared-crypto';
import { RECOVERY_WORDLISTS, type RecoveryWordlist } from '@tapkeypass/shared-types';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

type Step = 'intro' | 'words' | 'verify';

/** Tres posiciones distintas al azar (índices 0–23) para comprobar que el usuario anotó el código. */
function pickCheckPositions(): number[] {
  const positions = new Set<number>();
  while (positions.size < 3) {
    // CSPRNG del teléfono (expo-crypto); el sesgo de módulo es irrelevante para elegir posiciones.
    for (const value of randomBytes(8)) {
      positions.add(value % 24);
      if (positions.size === 3) {
        break;
      }
    }
  }
  return Array.from(positions).sort((a, b) => a - b);
}

const fold = (word: string): string => word.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

export const RecoveryKitCard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const recoveryEnabled = useMobileAppStore((s) => s.recoveryEnabled);
  const pushEnabled = useMobileAppStore((s) => s.pushEnabled);
  const generateRecoveryWords = useMobileAppStore((s) => s.generateRecoveryWords);
  const enableRecovery = useMobileAppStore((s) => s.enableRecovery);
  const disableRecovery = useMobileAppStore((s) => s.disableRecovery);
  const setPushEnabled = useMobileAppStore((s) => s.setPushEnabled);

  const [step, setStep] = useState<Step>('intro');
  const [wordlist, setWordlist] = useState<RecoveryWordlist>(i18n.language === 'en' ? 'en' : 'es');
  const [words, setWords] = useState<string[]>([]);
  const [checks, setChecks] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [working, setWorking] = useState<boolean>(false);

  const reset = useCallback(() => {
    setWords([]);
    setAnswers({});
    setChecks([]);
    setStep('intro');
  }, []);

  const handleGenerate = useCallback(() => {
    setWords(generateRecoveryWords(wordlist));
    setStep('words');
  }, [generateRecoveryWords, wordlist]);

  const allChecksCorrect = useMemo(
    () => checks.length === 3 && checks.every((index) => fold(answers[index] ?? '') === fold(words[index] ?? '')),
    [answers, checks, words],
  );

  const handleActivate = useCallback(async () => {
    setWorking(true);
    try {
      await enableRecovery(words);
      reset();
    } catch {
      // El aviso ya se muestra en el banner del store.
    } finally {
      setWorking(false);
    }
  }, [enableRecovery, reset, words]);

  const handleDisable = useCallback(() => {
    Alert.alert(t('recovery.disableTitle'), t('recovery.disableBody'), [
      { text: t('detail.cancel'), style: 'cancel' },
      { text: t('recovery.disableConfirm'), style: 'destructive', onPress: () => void disableRecovery() },
    ]);
  }, [disableRecovery, t]);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('recovery.title')}</Text>

      {recoveryEnabled ? (
        <>
          <Text style={styles.statusOn}>{t('recovery.enabledStatus')}</Text>
          <Text style={styles.body}>{t('recovery.enabledHint')}</Text>
          <PrimaryButton label={t('recovery.disable')} variant="secondary" disabled={!unlocked} onPress={handleDisable} />
        </>
      ) : null}

      {!recoveryEnabled && step === 'intro' ? (
        <>
          <Text style={styles.body}>{t('recovery.intro')}</Text>
          <Text style={styles.label}>{t('recovery.language')}</Text>
          <View style={styles.chips}>
            {RECOVERY_WORDLISTS.map((option) => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: option === wordlist }}
                onPress={() => setWordlist(option)}
                style={[styles.chip, option === wordlist && styles.chipSelected]}
              >
                <Text style={styles.chipText}>{t(`recovery.languages.${option}`)}</Text>
              </Pressable>
            ))}
          </View>
          <PrimaryButton label={t('recovery.generate')} disabled={!unlocked} onPress={handleGenerate} />
        </>
      ) : null}

      {!recoveryEnabled && step === 'words' ? (
        <>
          <Text style={styles.warning}>{t('recovery.writeDown')}</Text>
          <View style={styles.grid} accessibilityLabel={t('recovery.wordsA11y')}>
            {words.map((word, index) => (
              <View key={`${index}-${word}`} style={styles.wordCell}>
                <Text style={styles.wordIndex}>{index + 1}</Text>
                <Text style={styles.word} selectable={false}>
                  {word}
                </Text>
              </View>
            ))}
          </View>
          <PrimaryButton
            label={t('recovery.wroteThem')}
            onPress={() => {
              setChecks(pickCheckPositions());
              setStep('verify');
            }}
          />
          <PrimaryButton label={t('detail.cancel')} variant="secondary" onPress={reset} />
        </>
      ) : null}

      {!recoveryEnabled && step === 'verify' ? (
        <>
          <Text style={styles.body}>{t('recovery.verifyIntro')}</Text>
          {checks.map((index) => (
            <View key={index} style={styles.verifyRow}>
              <Text style={styles.label}>{t('recovery.wordNumber', { number: index + 1 })}</Text>
              <TextInput
                value={answers[index] ?? ''}
                onChangeText={(value) => setAnswers((current) => ({ ...current, [index]: value }))}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={t('recovery.wordNumber', { number: index + 1 })}
                style={styles.input}
              />
            </View>
          ))}
          <Text style={styles.body}>{t('recovery.uploadExplainer')}</Text>
          <PrimaryButton
            label={t('recovery.activate')}
            disabled={!allChecksCorrect || working}
            onPress={() => void handleActivate()}
          />
          <PrimaryButton label={t('recovery.showAgain')} variant="secondary" onPress={() => setStep('words')} />
        </>
      ) : null}

      <View style={styles.pushRow}>
        <View style={styles.pushText}>
          <Text style={styles.label}>{t('push.title')}</Text>
          <Text style={styles.body}>{t('push.hint')}</Text>
        </View>
        <Switch
          value={pushEnabled}
          disabled={!unlocked}
          onValueChange={(value) => void setPushEnabled(value)}
          accessibilityLabel={t('push.title')}
          trackColor={{ true: theme.colors.brand, false: theme.colors.border }}
          thumbColor={theme.colors.panelElevated}
        />
      </View>
    </View>
  );
};

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.lg,
      padding: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    title: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: 15,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: 13,
      lineHeight: 19,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: 12,
    },
    statusOn: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.successInk,
      fontSize: 14,
    },
    warning: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.warningInk,
      backgroundColor: theme.colors.warningSoft,
      borderRadius: theme.radius.md,
      padding: theme.spacing.md,
      fontSize: 13,
      lineHeight: 19,
      overflow: 'hidden',
    },
    chips: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    chipSelected: {
      borderColor: theme.colors.brand,
      borderWidth: 2,
    },
    chipText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    wordCell: {
      width: '31%',
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
      paddingVertical: 6,
      paddingHorizontal: 8,
      borderRadius: theme.radius.sm,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    wordIndex: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.muted,
      fontSize: 11,
      minWidth: 18,
    },
    word: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: 13,
      flexShrink: 1,
    },
    verifyRow: {
      gap: 4,
    },
    input: {
      fontFamily: theme.fonts.mono,
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      paddingHorizontal: theme.spacing.md,
      minHeight: 46,
      fontSize: 15,
    },
    pushRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingTop: theme.spacing.md,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    pushText: {
      flex: 1,
      gap: 2,
    },
  });
