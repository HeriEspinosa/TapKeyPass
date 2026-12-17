/**
 * Fase 7c: consola con SSO sobre repositorios en memoria.
 * Autor: Ing. Heri Espinosa
 *
 * Ejecuta la batería compartida (`support/console-suite.ts`) y las reglas puras de concesiones.
 */

import { describe, expect, it } from 'vitest';
import { groupsFromClaims, roleFromGrants, ssoRef } from '../core/console/sso-grants.js';
import { createMemoryConsoleRepositories } from '../infrastructure/console/memory-repositories.js';
import { createMemoryMailboxRepositories } from '../infrastructure/mailbox/memory-repositories.js';
import { createMemoryOrganizationRepositories } from '../infrastructure/organization/memory-repositories.js';
import { defineConsoleSuite } from './support/console-suite.js';

defineConsoleSuite('consola con SSO en memoria', () => ({
  mailbox: createMemoryMailboxRepositories(),
  organizations: createMemoryOrganizationRepositories(),
  console: createMemoryConsoleRepositories(),
}));

describe('reglas de concesiones SSO', () => {
  it('solo cuenta una lista de textos en la claim de grupos, normalizada y con tope', () => {
    expect(groupsFromClaims({ groups: ['  TI ', 7, '', 'ventas'] }, 'groups')).toEqual(['TI', 'ventas']);
    expect(groupsFromClaims({ groups: 'TI' }, 'groups')).toEqual([]);
    expect(groupsFromClaims({}, 'groups')).toEqual([]);
    expect(groupsFromClaims({ groups: Array.from({ length: 500 }, (_, index) => `g${index}`) }, 'groups')).toHaveLength(200);
  });

  it('gana el rol más alto y un correo nulo nunca coincide', () => {
    const grants = [
      { kind: 'group', value: 'TI', role: 'auditor' },
      { kind: 'email', value: 'ana@example.com', role: 'admin' },
    ] as const;
    expect(roleFromGrants(grants, { email: 'ana@example.com', groups: ['TI'] })).toBe('admin');
    expect(roleFromGrants(grants, { email: null, groups: ['TI'] })).toBe('auditor');
    expect(roleFromGrants(grants, { email: null, groups: [] })).toBeNull();
  });

  it('la referencia seudónima es estable y distinta por emisor y por persona', () => {
    const ref = ssoRef('https://idp.example.com', 'persona-1');
    expect(ref).toMatch(/^[0-9a-f]{32}$/);
    expect(ssoRef('https://idp.example.com', 'persona-1')).toBe(ref);
    expect(ssoRef('https://otro.example.com', 'persona-1')).not.toBe(ref);
    expect(ssoRef('https://idp.example.com', 'persona-2')).not.toBe(ref);
  });
});
