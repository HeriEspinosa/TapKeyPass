/**
 * Adaptador de fortaleza de contraseñas basado en zxcvbn-ts (diccionarios común, inglés y español).
 * Autor: Ing. Heri Espinosa
 *
 * Todo el análisis ocurre en el teléfono: ninguna contraseña sale del dispositivo.
 * El estimador se construye la primera vez que se usa, porque cargar los diccionarios
 * cuesta algunos milisegundos y no hace falta hacerlo al abrir la app.
 */

import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import { adjacencyGraphs, dictionary as commonDictionary } from '@zxcvbn-ts/language-common';
import { dictionary as englishDictionary } from '@zxcvbn-ts/language-en';
import { dictionary as spanishDictionary } from '@zxcvbn-ts/language-es-es';
import type { PasswordStrengthPort } from '../core/ports.js';

export class ZxcvbnStrengthAdapter implements PasswordStrengthPort {
  private estimator: ZxcvbnFactory | null = null;

  public score(password: string, userInputs: readonly string[]): 0 | 1 | 2 | 3 | 4 {
    return this.getEstimator().check(password, [...userInputs]).score;
  }

  private getEstimator(): ZxcvbnFactory {
    if (!this.estimator) {
      this.estimator = new ZxcvbnFactory({
        graphs: adjacencyGraphs,
        dictionary: { ...commonDictionary, ...englishDictionary, ...spanishDictionary },
      });
    }
    return this.estimator;
  }
}
