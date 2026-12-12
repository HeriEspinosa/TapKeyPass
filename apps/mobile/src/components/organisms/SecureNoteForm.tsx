/**
 * Organismo: formulario de nota segura (título + contenido).
 * Autor: Ing. Heri Espinosa
 *
 * El contenido se guarda cifrado con la Clave del Espacio elegido; nunca sale del teléfono.
 */

import type { CreateSecureNoteInput } from '@tapkeypass/shared-types';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';

interface SecureNoteFormProps {
  readonly saving: boolean;
  readonly onSubmit: (input: CreateSecureNoteInput) => void;
}

export const SecureNoteForm: React.FC<SecureNoteFormProps> = ({ saving, onSubmit }) => {
  const { t } = useTranslation();
  const styles = useThemedStyles(createFormStyles);
  const [title, setTitle] = useState<string>('');
  const [body, setBody] = useState<string>('');

  return (
    <View style={styles.form}>
      <Text style={styles.label}>{t('items.noteTitle')}</Text>
      <TextInput value={title} onChangeText={setTitle} style={styles.input} accessibilityLabel={t('items.noteTitle')} />

      <Text style={styles.label}>{t('items.noteBody')}</Text>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        numberOfLines={8}
        autoCorrect={false}
        style={[styles.input, styles.multiline]}
        accessibilityLabel={t('items.noteBody')}
      />

      <View style={styles.submit}>
        <PrimaryButton
          label={t('form.save')}
          disabled={saving}
          onPress={() => onSubmit({ title: title.trim(), body, tags: [], favorite: false })}
        />
      </View>
    </View>
  );
};

/** Estilos compartidos por los formularios de elementos (mismos tokens que el de credenciales). */
export const createFormStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    form: {
      gap: theme.spacing.sm,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: 12,
      marginTop: 6,
    },
    input: {
      fontFamily: theme.fonts.regular,
      backgroundColor: theme.colors.panel,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      paddingHorizontal: theme.spacing.md,
      minHeight: 46,
      fontSize: 15,
    },
    multiline: {
      minHeight: 160,
      paddingTop: 10,
      textAlignVertical: 'top',
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.panel,
    },
    chipSelected: {
      borderColor: theme.colors.brand,
      borderWidth: 2,
      backgroundColor: theme.colors.panelElevated,
    },
    chipText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
    hint: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 12,
    },
    submit: {
      marginTop: theme.spacing.md,
    },
  });
