/**
 * Organismo: formulario de secreto de API (token, clave o credencial de servicio).
 * Autor: Ing. Heri Espinosa
 *
 * Campos: nombre, secreto, entorno (producción / pruebas / desarrollo), endpoint HTTPS
 * opcional, fecha de caducidad opcional (AAAA-MM-DD) y notas.
 */

import {
  ApiSecretEnvironmentSchema,
  type ApiSecretEnvironment,
  type CreateApiSecretInput,
} from '@tapkeypass/shared-types';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';
import { createFormStyles } from './SecureNoteForm.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

interface ApiSecretFormProps {
  readonly saving: boolean;
  readonly onSubmit: (input: CreateApiSecretInput) => void;
}

/** Convierte "AAAA-MM-DD" al final de ese día en UTC; cualquier otro texto se deja tal cual para que Zod lo rechace. */
function toExpiryIso(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return DATE_ONLY_REGEX.test(trimmed) ? `${trimmed}T23:59:59.000Z` : trimmed;
}

export const ApiSecretForm: React.FC<ApiSecretFormProps> = ({ saving, onSubmit }) => {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createFormStyles);
  const [name, setName] = useState<string>('');
  const [secret, setSecret] = useState<string>('');
  const [environment, setEnvironment] = useState<ApiSecretEnvironment | undefined>(undefined);
  const [endpoint, setEndpoint] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  return (
    <View style={styles.form}>
      <Text style={styles.label}>{t('items.apiName')}</Text>
      <TextInput value={name} onChangeText={setName} style={styles.input} accessibilityLabel={t('items.apiName')} />

      <Text style={styles.label}>{t('items.apiSecret')}</Text>
      <TextInput
        value={secret}
        onChangeText={setSecret}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        accessibilityLabel={t('items.apiSecret')}
      />

      <Text style={styles.label}>{t('items.apiEnvironment')}</Text>
      <View style={styles.chips}>
        {ApiSecretEnvironmentSchema.options.map((option) => {
          const selected = option === environment;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setEnvironment(selected ? undefined : option)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={styles.chipText}>{t(`items.environments.${option}`)}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>{t('items.apiEndpoint')}</Text>
      <TextInput
        value={endpoint}
        onChangeText={setEndpoint}
        placeholder="https://api.example.com"
        placeholderTextColor={theme.colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={styles.input}
        accessibilityLabel={t('items.apiEndpoint')}
      />

      <Text style={styles.label}>{t('items.apiExpires')}</Text>
      <TextInput
        value={expiresAt}
        onChangeText={setExpiresAt}
        placeholder={t('items.apiExpiresPlaceholder')}
        placeholderTextColor={theme.colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        accessibilityLabel={t('items.apiExpires')}
      />

      <Text style={styles.label}>{t('form.notes')}</Text>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
        style={[styles.input, styles.multiline]}
        accessibilityLabel={t('form.notes')}
      />

      <View style={styles.submit}>
        <PrimaryButton
          label={t('form.save')}
          disabled={saving}
          onPress={() =>
            onSubmit({
              name: name.trim(),
              secret,
              environment,
              endpoint: endpoint.trim().length > 0 ? endpoint.trim() : undefined,
              expiresAt: toExpiryIso(expiresAt),
              notes: notes.trim().length > 0 ? notes.trim() : undefined,
              tags: [],
              favorite: false,
            })
          }
        />
      </View>
    </View>
  );
};
