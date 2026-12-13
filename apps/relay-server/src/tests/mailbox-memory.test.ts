/**
 * Buzón cifrado con el repositorio en memoria (siempre se ejecuta).
 * Autor: Ing. Heri Espinosa
 */

import { createMemoryMailboxRepositories } from '../infrastructure/mailbox/memory-repositories.js';
import { defineMailboxSuite } from './support/mailbox-suite.js';

defineMailboxSuite('repositorio en memoria', createMemoryMailboxRepositories);
