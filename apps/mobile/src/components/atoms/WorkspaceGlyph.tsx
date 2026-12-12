/**
 * Átomo: glifo de un espacio de trabajo (icono sobre una pastilla del color del espacio).
 * Autor: Ing. Heri Espinosa
 *
 * Es decorativo: el nombre del espacio siempre acompaña al glifo, por eso queda oculto
 * para los lectores de pantalla.
 */

import type { WorkspaceIcon } from '@tapkeypass/shared-types';
import {
  Briefcase,
  Building,
  Code,
  Heart,
  House,
  KeyRound,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppTheme } from '../../common/hooks/use-app-theme.js';

const WORKSPACE_ICONS: Readonly<Record<WorkspaceIcon, LucideIcon>> = {
  person: User,
  briefcase: Briefcase,
  users: Users,
  code: Code,
  building: Building,
  home: House,
  heart: Heart,
  key: KeyRound,
};

interface WorkspaceGlyphProps {
  readonly icon: WorkspaceIcon;
  readonly color: string;
  readonly size?: number;
}

export const WorkspaceGlyph: React.FC<WorkspaceGlyphProps> = React.memo(({ icon, color, size = 28 }) => {
  const theme = useAppTheme();
  const Icon = WORKSPACE_ICONS[icon];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.badge, { width: size, height: size, borderRadius: size / 3, backgroundColor: color }]}
    >
      <View style={[styles.inner, { borderRadius: size / 4, backgroundColor: theme.colors.panel }]}>
        <Icon size={size * 0.5} color={theme.colors.ink} />
      </View>
    </View>
  );
});

WorkspaceGlyph.displayName = 'WorkspaceGlyph';

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  inner: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
