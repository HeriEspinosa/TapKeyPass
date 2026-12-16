/**
 * Navegación consciente del idioma: `Link`, `usePathname`, etc. añaden `/es` o `/en` solos.
 * Autor: Ing. Heri Espinosa
 */
import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

export const { Link, getPathname, redirect, usePathname, useRouter } = createNavigation(routing);
