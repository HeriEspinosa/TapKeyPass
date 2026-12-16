/**
 * Pruebas del planificador de inicios de sesión capturados en el navegador (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Verifica que una oferta de guardado:
 * - crea un elemento nuevo cuando no hay cuenta del sitio con ese usuario;
 * - actualiza la contraseña si la cuenta existe y cambió, o no hace nada si es igual;
 * - acepta subdominios del mismo sitio, pero JAMÁS toca credenciales de otro sitio;
 * - deduce el nombre del servicio del catálogo o del dominio.
 */

import type { LoginItem, SecureNoteItem, VaultItem } from '@tapkeypass/shared-types';
import { describe, expect, it } from 'vitest';
import {
  buildLoginInput,
  findMatchingLogin,
  planCapturedLogin,
  suggestServiceName,
} from '../core/captured-login.js';

const WORKSPACE_ID = '9f0b7a4e-2d43-4d8b-9a37-0f2a6c1d5e11';
const NOW = '2026-12-01T10:00:00.000Z';

function login(overrides: Partial<LoginItem> & Pick<LoginItem, 'id' | 'domain' | 'username'>): LoginItem {
  return {
    type: 'login',
    workspaceId: WORKSPACE_ID,
    serviceName: 'Servicio',
    iconKey: 'custom',
    accentColor: '#0D9488',
    password: 'Antigua#Clave2025',
    tags: [],
    favorite: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const note: SecureNoteItem = {
  type: 'secure_note',
  id: '2c7d1b0e-8a1f-4c3e-9d5b-6f4a2e1c0b99',
  workspaceId: WORKSPACE_ID,
  title: 'example.com',
  body: 'ana@example.com',
  tags: [],
  favorite: false,
  createdAt: NOW,
  updatedAt: NOW,
};

const exampleLogin = login({
  id: '5b1e3f2a-7c4d-4e8b-a1f0-3d2c6b9e8a71',
  serviceName: 'Example',
  domain: 'www.example.com',
  username: 'Ana@Example.com',
});
const otherSiteLogin = login({
  id: '0e9d8c7b-6a5f-4e3d-8c2b-1a0f9e8d7c64',
  serviceName: 'Phishing',
  domain: 'example-login.net',
  username: 'ana@example.com',
});
const vault: VaultItem[] = [note, otherSiteLogin, exampleLogin];

describe('findMatchingLogin', () => {
  it('encuentra la cuenta del mismo sitio aunque el usuario cambie de mayúsculas', () => {
    expect(findMatchingLogin(vault, 'example.com', ' ana@example.com ')?.id).toBe(exampleLogin.id);
  });

  it('acepta subdominios del mismo dominio registrable', () => {
    expect(findMatchingLogin(vault, 'accounts.example.com', 'ana@example.com')?.id).toBe(exampleLogin.id);
  });

  it('prefiere la coincidencia exacta de host sobre la del mismo sitio', () => {
    const exact = login({
      id: '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c21',
      domain: 'accounts.example.com',
      username: 'ana@example.com',
    });
    expect(findMatchingLogin([exampleLogin, exact], 'accounts.example.com', 'ana@example.com')?.id).toBe(
      exact.id,
    );
  });

  it('nunca devuelve una credencial de otro sitio con el mismo usuario', () => {
    expect(findMatchingLogin([otherSiteLogin, note], 'example.com', 'ana@example.com')).toBeNull();
  });
});

describe('planCapturedLogin', () => {
  it('propone actualizar si la contraseña cambió', () => {
    const plan = planCapturedLogin(vault, {
      hostname: 'example.com',
      username: 'ana@example.com',
      password: 'Nueva#Clave2026',
    });
    expect(plan).toEqual({ action: 'update', itemId: exampleLogin.id, serviceName: 'Example' });
  });

  it('no hace nada si la contraseña es la misma', () => {
    const plan = planCapturedLogin(vault, {
      hostname: 'www.example.com',
      username: 'ana@example.com',
      password: exampleLogin.password,
    });
    expect(plan.action).toBe('unchanged');
  });

  it('propone crear si el usuario es otro', () => {
    const plan = planCapturedLogin(vault, {
      hostname: 'example.com',
      username: 'luis@example.com',
      password: 'Otra#Clave2026',
    });
    expect(plan.action).toBe('create');
    if (plan.action === 'create') {
      expect(plan.input).toMatchObject({
        serviceName: 'example.com',
        domain: 'example.com',
        username: 'luis@example.com',
        password: 'Otra#Clave2026',
        iconKey: 'custom',
        tags: [],
        favorite: false,
      });
    }
  });
});

describe('suggestServiceName y buildLoginInput', () => {
  it('usa el nombre del catálogo cuando reconoce el servicio', () => {
    expect(suggestServiceName('accounts.google.com')).toBe('Google');
  });

  it('usa el host sin «www.» para sitios desconocidos', () => {
    expect(suggestServiceName('www.mi-tienda.example')).toBe('mi-tienda.example');
  });

  it('rechaza un usuario vacío (la hoja exige escribirlo)', () => {
    expect(() => buildLoginInput({ hostname: 'example.com', username: '   ', password: 'x' })).toThrow();
  });
});
