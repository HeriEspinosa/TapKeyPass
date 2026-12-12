/**
 * Molécula: selector horizontal de espacios de trabajo.
 * Autor: Ing. Heri Espinosa
 *
 * Cada opción muestra el glifo con el color del espacio y su nombre. Opcionalmente añade
 * una opción "Todos" (sin filtro) y un botón para crear un espacio nuevo.
 * Accesibilidad: cada opción es un botón de al menos 44 px con estado `selected`.
 */

import type { Workspace } from '@tapkeypass/shared-types';
import { FolderPlus, Layers } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';
import { WorkspaceGlyph } from '../atoms/WorkspaceGlyph.js';

interface WorkspacePickerProps {
  readonly workspaces: readonly Workspace[];
  readonly selectedId: string | null;
  readonly onSelect: (workspaceId: string | null) => void;
  /** Si se indica, añade la opción "Todos" con este texto. */
  readonly allLabel?: string;
  /** Si se indica, añade el botón para crear un espacio con este texto. */
  readonly createLabel?: string;
  readonly onCreate?: () => void;
  readonly accessibilityLabel: string;
}

export const WorkspacePicker: React.FC<WorkspacePickerProps> = ({
  workspaces,
  selectedId,
  onSelect,
  allLabel,
  createLabel,
  onCreate,
  accessibilityLabel,
}) => {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={accessibilityLabel}
      contentContainerStyle={styles.row}
    >
      {allLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: selectedId === null }}
          onPress={() => onSelect(null)}
          style={[styles.chip, selectedId === null && styles.chipSelected]}
        >
          <Layers size={16} color={theme.colors.ink} />
          <Text style={styles.chipText}>{allLabel}</Text>
        </Pressable>
      ) : null}
      {workspaces.map((workspace) => {
        const selected = workspace.id === selectedId;
        return (
          <Pressable
            key={workspace.id}
            accessibilityRole="button"
            accessibilityLabel={workspace.name}
            accessibilityState={{ selected }}
            onPress={() => onSelect(workspace.id)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <WorkspaceGlyph icon={workspace.icon} color={workspace.color} size={24} />
            <Text style={styles.chipText} numberOfLines={1}>
              {workspace.name}
            </Text>
          </Pressable>
        );
      })}
      {createLabel && onCreate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={createLabel}
          onPress={onCreate}
          style={[styles.chip, styles.createChip]}
        >
          <FolderPlus size={16} color={theme.colors.brandInk} />
          <Text style={styles.createText}>{createLabel}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
};

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    row: {
      gap: theme.spacing.sm,
      paddingVertical: 4,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 44,
      maxWidth: 200,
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
      flexShrink: 1,
    },
    createChip: {
      borderStyle: 'dashed',
    },
    createText: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.brandInk,
      fontSize: 13,
    },
  });
