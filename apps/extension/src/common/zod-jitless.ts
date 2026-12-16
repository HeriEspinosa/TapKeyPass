/**
 * Configuración de Zod para la extensión: modo `jitless`.
 * Autor: Ing. Heri Espinosa
 *
 * Zod 4 prueba si puede compilar validadores con `new Function`. La CSP de Manifest V3 lo
 * prohíbe: la prueba falla sin consecuencias, pero el navegador registra una violación de la
 * política de seguridad en cada contexto. Con `jitless` la prueba no se ejecuta y la validación
 * usa siempre el intérprete. Se importa PRIMERO en cada punto de entrada (Popup, Service Worker
 * y Content Script), porque cada uno empaqueta su propia copia de Zod.
 */

import { z } from 'zod';

z.config({ jitless: true });
