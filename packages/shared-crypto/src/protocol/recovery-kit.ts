/**
 * Kit de recuperación: código de 24 palabras (BIP-39, listas en español e inglés).
 * Autor: Ing. Heri Espinosa
 *
 * El código representa 256 bits de entropía generados con el CSPRNG del dispositivo.
 * De esa entropía se derivan, con separación de dominios:
 * - `recoveryId` (16 bytes) y `authKey` (32 bytes) con HKDF: sirven para localizar y autorizar
 *   el respaldo en el relay sin cuenta ni correo. El relay guarda solo el hash de `authKey`.
 * - La clave de envoltura con **Argon2id** (sal aleatoria guardada en el respaldo): cifra la
 *   Clave Raíz de la bóveda con XChaCha20-Poly1305.
 *
 * El respaldo incluye además el sobre de la bóveda v2 tal como está en disco, que ya está
 * cifrado con la Clave Raíz. Resultado: el relay guarda datos que no puede abrir, y quien tenga
 * las 24 palabras puede restaurar la bóveda completa en un teléfono nuevo.
 *
 * El teléfono NUNCA guarda las palabras: solo `recoveryId` y `authKey`, para poder actualizar
 * el respaldo cuando cambia la bóveda.
 */

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js';
import { wordlist as spanishWordlist } from '@scure/bip39/wordlists/spanish.js';
import {
  CRYPTO_ALGORITHMS,
  CryptoError,
  MAILBOX,
  RECOVERY_BACKUP_FORMAT,
  RECOVERY_WORDLISTS,
  RecoveryBackupSchema,
  TapKeyPassError,
  type Argon2Params,
  type RecoveryBackup,
  type RecoveryLocator,
  type RecoveryWordlist,
} from '@tapkeypass/shared-types';
import { decryptAead, encryptAead } from '../core/aead.js';
import { decodeBase64Url, encodeBase64Url, randomBytes, utf8ToBytes, zeroize } from '../core/bytes.js';
import { DEFAULT_ARGON2_PARAMS, deriveVaultKeyArgon2id } from '../core/kdf.js';

export const RECOVERY_PHRASE_WORDS = 24;

const WORDLISTS: Readonly<Record<RecoveryWordlist, readonly string[]>> = {
  es: spanishWordlist,
  en: englishWordlist,
};

const RECOVERY_SALT = utf8ToBytes('TAPKEYPASS-RECOVERY-V1');

/** Quita acentos y pasa a minúsculas para que «abaco» y «ábaco» sean la misma palabra. */
function foldWord(word: string): string {
  return word.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Genera un código nuevo de 24 palabras con 256 bits del CSPRNG registrado.
 */
export function generateRecoveryPhrase(wordlist: RecoveryWordlist): string[] {
  const entropy = randomBytes(32);
  try {
    return entropyToMnemonic(entropy, [...WORDLISTS[wordlist]]).split(' ');
  } finally {
    zeroize(entropy);
  }
}

export interface ResolvedRecoveryPhrase {
  readonly wordlist: RecoveryWordlist;
  /** Palabras exactamente como aparecen en la lista oficial (con acentos). */
  readonly words: readonly string[];
}

/**
 * Interpreta el texto que escribe el usuario: separa palabras, admite mayúsculas y faltas de
 * acentos, detecta el idioma y valida la suma de verificación BIP-39.
 * Devuelve `null` si no es un código válido de 24 palabras.
 */
export function resolveRecoveryPhrase(input: string): ResolvedRecoveryPhrase | null {
  const typed = input
    .trim()
    .split(/[\s,]+/)
    .filter((word) => word.length > 0)
    .map(foldWord);
  if (typed.length !== RECOVERY_PHRASE_WORDS) {
    return null;
  }
  for (const wordlist of RECOVERY_WORDLISTS) {
    const byFolded = new Map(WORDLISTS[wordlist].map((word) => [foldWord(word), word]));
    const words = typed.map((word) => byFolded.get(word));
    if (words.every((word): word is string => word !== undefined)) {
      const phrase = words.join(' ');
      if (validateMnemonic(phrase, [...WORDLISTS[wordlist]])) {
        return { wordlist, words };
      }
    }
  }
  return null;
}

function phraseEntropy(phrase: ResolvedRecoveryPhrase): Uint8Array {
  return mnemonicToEntropy(phrase.words.join(' '), [...WORDLISTS[phrase.wordlist]]);
}

/**
 * Deriva el localizador del respaldo (identificador + clave de autorización) a partir del código.
 */
export function deriveRecoveryLocator(phrase: ResolvedRecoveryPhrase): RecoveryLocator {
  const entropy = phraseEntropy(phrase);
  try {
    const recoveryId = hkdf(sha256, entropy, RECOVERY_SALT, utf8ToBytes('tapkeypass:recovery:id'), MAILBOX.RECOVERY_ID_BYTES);
    const authKey = hkdf(sha256, entropy, RECOVERY_SALT, utf8ToBytes('tapkeypass:recovery:auth'), MAILBOX.RECOVERY_AUTH_KEY_BYTES);
    return { recoveryId: encodeBase64Url(recoveryId), authKeyB64: encodeBase64Url(authKey) };
  } finally {
    zeroize(entropy);
  }
}

function wrapAad(recoveryId: string, backup: Pick<RecoveryBackup, 'wordlist' | 'kdfParams' | 'saltB64'>): Uint8Array {
  const params = backup.kdfParams;
  return utf8ToBytes(
    `${RECOVERY_BACKUP_FORMAT}|${recoveryId}|${backup.wordlist}|m=${params.memoryKiB}|t=${params.iterations}|p=${params.parallelism}|${backup.saltB64}`,
  );
}

/** Clave de envoltura: Argon2id sobre el código canónico (palabras oficiales separadas por espacio). */
function deriveWrapKey(phrase: ResolvedRecoveryPhrase, salt: Uint8Array, params: Argon2Params): Uint8Array {
  return deriveVaultKeyArgon2id(phrase.words.join(' '), salt, params);
}

export interface CreateRecoveryBackupParams {
  readonly phrase: ResolvedRecoveryPhrase;
  readonly rootKey: Uint8Array;
  /** Sobre de la bóveda v2 tal como está en disco (ya cifrado con la Clave Raíz). */
  readonly sealedVault: Record<string, unknown>;
  readonly nowMs: number;
  readonly kdfParams?: Argon2Params;
}

/**
 * Crea el respaldo de recuperación y su localizador. La Clave Raíz queda envuelta con la clave
 * derivada del código; el sobre de la bóveda viaja tal cual (ya está cifrado).
 */
export function createRecoveryBackup(params: CreateRecoveryBackupParams): {
  readonly locator: RecoveryLocator;
  readonly backup: RecoveryBackup;
} {
  const locator = deriveRecoveryLocator(params.phrase);
  const kdfParams = params.kdfParams ?? DEFAULT_ARGON2_PARAMS;
  const salt = randomBytes(32);
  const header = { wordlist: params.phrase.wordlist, kdfParams, saltB64: encodeBase64Url(salt) };
  const wrapKey = deriveWrapKey(params.phrase, salt, kdfParams);
  try {
    const wrapped = encryptAead(wrapKey, params.rootKey, wrapAad(locator.recoveryId, header), CRYPTO_ALGORITHMS.AEAD_PRIMARY);
    const backup: RecoveryBackup = {
      format: RECOVERY_BACKUP_FORMAT,
      kdf: CRYPTO_ALGORITHMS.KDF_VAULT,
      ...header,
      wrappedRootKey: {
        nonceB64: encodeBase64Url(wrapped.nonce),
        ciphertextB64: encodeBase64Url(wrapped.ciphertext),
      },
      sealedVault: params.sealedVault,
      updatedAt: params.nowMs,
    };
    return { locator, backup };
  } finally {
    zeroize(wrapKey);
  }
}

/**
 * Sustituye el sobre de la bóveda en un respaldo existente sin necesitar el código
 * (la Clave Raíz envuelta no cambia).
 */
export function refreshRecoveryBackup(
  backup: RecoveryBackup,
  sealedVault: Record<string, unknown>,
  nowMs: number,
): RecoveryBackup {
  return { ...backup, sealedVault, updatedAt: nowMs };
}

/**
 * Recupera la Clave Raíz de un respaldo con el código de 24 palabras.
 * Lanza `RECOVERY_PHRASE_INVALID` si el código no corresponde a este respaldo.
 */
export function openRecoveryBackup(phrase: ResolvedRecoveryPhrase, rawBackup: unknown): {
  readonly rootKey: Uint8Array;
  readonly sealedVault: Record<string, unknown>;
} {
  const parsed = RecoveryBackupSchema.safeParse(rawBackup);
  if (!parsed.success) {
    throw new TapKeyPassError('RECOVERY_NOT_FOUND', 'El respaldo de recuperación está corrupto.');
  }
  const backup = parsed.data;
  const locator = deriveRecoveryLocator(phrase);
  const wrapKey = deriveWrapKey(phrase, decodeBase64Url(backup.saltB64), backup.kdfParams);
  try {
    const rootKey = decryptAead(
      wrapKey,
      decodeBase64Url(backup.wrappedRootKey.nonceB64),
      decodeBase64Url(backup.wrappedRootKey.ciphertextB64),
      wrapAad(locator.recoveryId, backup),
      CRYPTO_ALGORITHMS.AEAD_PRIMARY,
    );
    return { rootKey, sealedVault: backup.sealedVault };
  } catch (error) {
    if (error instanceof CryptoError) {
      throw new TapKeyPassError('RECOVERY_PHRASE_INVALID', 'El código no corresponde a este respaldo.');
    }
    throw error;
  } finally {
    zeroize(wrapKey);
  }
}
