/**
 * Generador criptográfico CSPRNG de contraseñas fuertes sin sesgo de módulo.
 * Autor: Ing. Heri Espinosa
 */

import { randomBytes } from '@tapkeypass/shared-crypto';

const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWERCASE = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}';

export interface PasswordGeneratorOptions {
  readonly length?: number;
  readonly includeSymbols?: boolean;
}

function secureRandomIndex(maxExclusive: number): number {
  const limit = 256 - (256 % maxExclusive);
  for (;;) {
    const sample = randomBytes(1)[0] ?? 0;
    if (sample < limit) {
      return sample % maxExclusive;
    }
  }
}

/**
 * Genera una contraseña aleatoria de alta entropía garantizando al menos un carácter
 * de cada clase (mayúsculas, minúsculas, dígitos y opcionalmente símbolos) y barajado
 * con Fisher-Yates criptográfico.
 */
export function generateStrongPassword(options: PasswordGeneratorOptions = {}): string {
  const length = Math.max(12, Math.min(64, options.length ?? 20));
  const includeSymbols = options.includeSymbols ?? true;

  const pools = includeSymbols
    ? [UPPERCASE, LOWERCASE, DIGITS, SYMBOLS]
    : [UPPERCASE, LOWERCASE, DIGITS];
  const combinedAlphabet = pools.join('');

  const chars: string[] = pools.map((pool) => pool.charAt(secureRandomIndex(pool.length)));

  while (chars.length < length) {
    chars.push(combinedAlphabet.charAt(secureRandomIndex(combinedAlphabet.length)));
  }

  // Barajado criptográfico Fisher-Yates para evitar posiciones predecibles
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomIndex(i + 1);
    const tmp = chars[i] ?? '';
    chars[i] = chars[j] ?? '';
    chars[j] = tmp;
  }

  return chars.join('');
}
