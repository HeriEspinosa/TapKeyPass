/**
 * Archivos de las tipografías de la marca para `expo-font` (Space Grotesk, IBM Plex Sans e
 * IBM Plex Mono, licencia SIL OFL 1.1). Se importa cada peso por su subruta para que Metro
 * empaquete solo los cinco archivos que la interfaz usa, no la familia completa.
 * Autor: Ing. Heri Espinosa
 */

import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono/500Medium';
import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';
import { IBMPlexSans_700Bold } from '@expo-google-fonts/ibm-plex-sans/700Bold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import type { MobileFontFamily } from '../common/tokens.js';

/** Mapa familia → módulo de fuente. `satisfies` garantiza que no falte ni sobre ninguna. */
export const BRAND_FONT_ASSETS = {
  SpaceGrotesk_700Bold,
  IBMPlexSans_400Regular,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
  IBMPlexMono_500Medium,
} satisfies Record<MobileFontFamily, number>;
