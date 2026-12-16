/**
 * Molécula: fila de la lista para notas seguras, secretos de API y llaves de acceso.
 * Autor: Ing. Heri Espinosa
 *
 * Nunca muestra el contenido secreto: solo el título, el tipo, el espacio y,
 * en los secretos de API, el entorno (producción, pruebas o desarrollo). Las llaves de acceso
 * se titulan con el nombre del sitio.
 */

import type { ApiSecretItem, PasskeyItem, SecureNoteItem, Workspace } from '@tapkeypass/shared-types';
import { KeyRound, KeySquare, StickyNote } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { WorkspaceGlyph } from '../atoms/WorkspaceGlyph.js';

interface VaultItemRowProps {
  readonly item: SecureNoteItem | ApiSecretItem | PasskeyItem;
  readonly workspace: Workspace | undefined;
  /** Texto ya traducido del tipo y, si aplica, del entorno. */
  readonly subtitle: string;
  readonly onOpen: (itemId: string) => void;
}

export const VaultItemRow: React.FC<VaultItemRowProps> = React.memo(({ item, workspace, subtitle, onOpen }) => {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const handleOpen = useCallback(() => onOpen(item.id), [item.id, onOpen]);
  const title =
    item.type === 'secure_note' ? item.title : item.type === 'passkey' ? (item.rpName ?? item.rpId) : item.name;
  const Icon = item.type === 'secure_note' ? StickyNote : item.type === 'passkey' ? KeySquare : KeyRound;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={handleOpen}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.iconBox}>
        <Icon size={24} color={theme.colors.brandInk} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {workspace ? <WorkspaceGlyph icon={workspace.icon} color={workspace.color} size={26} /> : null}
    </Pressable>
  );
});

VaultItemRow.displayName = 'VaultItemRow';

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      minHeight: 64,
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.panel,
    },
    pressed: {
      opacity: 0.85,
    },
    iconBox: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.brandSoft,
    },
    text: {
      flex: 1,
    },
    title: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: 15,
    },
    subtitle: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: 12,
    },
  });
