/**
 * Hook de presentación que traduce avisos tipados (`AppNotice`) al idioma activo.
 * Autor: Ing. Heri Espinosa
 *
 * Uso: `const noticeText = useNoticeText(); noticeText(statusBanner)` devuelve el texto
 * traducido de `notices.<código>` interpolando los parámetros del aviso.
 */

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppNotice } from '../../core/notices.js';

export function useNoticeText(): (notice: AppNotice) => string {
  const { t } = useTranslation();
  return useCallback(
    (notice: AppNotice) => t(`notices.${notice.code}`, { ...notice.params }),
    [t],
  );
}
