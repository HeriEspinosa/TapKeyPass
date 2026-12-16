/**
 * Integridad del contenido tipado (`src/core`) frente a los textos: cada id que el sitio pinta
 * tiene su texto, y las reglas de negocio del contenido se cumplen (una pregunta en una sola
 * categoría, límites de plan con texto, etc.).
 * Autor: Ing. Heri Espinosa
 */
import { describe, expect, it } from 'vitest';
import es from '../common/i18n/messages/es.json';
import { CLAIM_IDS, CLAIMS } from '../core/claims';
import { DATA_KINDS, DATA_LOCATIONS, DATA_RESIDENCY, RESIDENCY_MODES } from '../core/data-residency';
import { PLATFORMS } from '../core/downloads';
import { FAQ_CATEGORIES, FAQ_CATEGORY_IDS, FAQ_ITEM_IDS } from '../core/faq';
import { CAPABILITY_IDS, FLOW_IDS, NON_GOAL_IDS } from '../core/features';
import {
  featuresForPlan,
  isLimitedFeature,
  PLAN_FEATURE_IDS,
  PLAN_FEATURE_MATRIX,
  PLAN_IDS,
  PLANS,
} from '@tapkeypass/shared-types';
import { ROADMAP, ROADMAP_MILESTONE_IDS, ROADMAP_STATUSES } from '../core/roadmap';
import { LEGAL_DOCUMENT_IDS, LEGAL_SECTIONS, SITE_PAGE_IDS, SITE_PAGES } from '../core/site-pages';

const keysOf = (value: object): string[] => Object.keys(value).sort();

describe('mapa de páginas', () => {
  it('cada página tiene título, descripción y etiqueta de navegación', () => {
    for (const id of SITE_PAGE_IDS) {
      expect(es.Pages[id].title, id).toBeTruthy();
      expect(es.Pages[id].description, id).toBeTruthy();
      expect(es.Nav[id], id).toBeTruthy();
    }
  });

  it('rutas únicas que empiezan por «/» y una entrada por id', () => {
    const paths = SITE_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.every((path) => path.startsWith('/'))).toBe(true);
    expect(SITE_PAGES.map((page) => page.id).sort()).toEqual([...SITE_PAGE_IDS].sort());
  });

  it('los documentos legales tienen exactamente las secciones declaradas', () => {
    for (const document of LEGAL_DOCUMENT_IDS) {
      expect(keysOf(es.Legal.documents[document].sections)).toEqual([...LEGAL_SECTIONS[document]].sort());
    }
  });
});

describe('planes', () => {
  it('cada plan y cada función tienen texto', () => {
    expect(keysOf(es.Pricing.plans)).toEqual([...PLAN_IDS].sort());
    expect(keysOf(es.Pricing.features)).toEqual([...PLAN_FEATURE_IDS].sort());
    expect(PLANS.map((plan) => plan.id)).toEqual([...PLAN_IDS]);
  });

  it('toda celda «limited» tiene un texto de límite', () => {
    for (const featureId of PLAN_FEATURE_IDS) {
      for (const planId of PLAN_IDS) {
        if (PLAN_FEATURE_MATRIX[featureId][planId] === 'limited') {
          expect(isLimitedFeature(featureId), `${featureId}/${planId}`).toBe(true);
        }
      }
    }
  });

  it('la bóveda sin límite está en todos los planes (promesa del plan Gratis)', () => {
    for (const planId of PLAN_IDS) {
      expect(featuresForPlan(planId)).toContain('vault');
    }
  });

  it('cada plan superior incluye todo lo del anterior', () => {
    for (let index = 1; index < PLAN_IDS.length; index += 1) {
      const previous = PLAN_IDS[index - 1];
      const current = PLAN_IDS[index];
      if (previous === undefined || current === undefined) {
        throw new Error('Índice de plan fuera de rango');
      }
      for (const featureId of featuresForPlan(previous)) {
        expect(featuresForPlan(current), `${current} ⊇ ${previous}: ${featureId}`).toContain(featureId);
      }
    }
  });
});

describe('preguntas frecuentes', () => {
  it('cada pregunta está en una sola categoría y todas tienen texto', () => {
    const placed = FAQ_CATEGORY_IDS.flatMap((categoryId) => FAQ_CATEGORIES[categoryId]);
    expect([...placed].sort()).toEqual([...FAQ_ITEM_IDS].sort());
    expect(keysOf(es.Faq.items)).toEqual([...FAQ_ITEM_IDS].sort());
    expect(keysOf(es.Faq.categories)).toEqual([...FAQ_CATEGORY_IDS].sort());
  });
});

describe('roadmap, descargas y portada', () => {
  it('cada hito aparece una vez y tiene texto', () => {
    expect(ROADMAP.map((milestone) => milestone.id).sort()).toEqual([...ROADMAP_MILESTONE_IDS].sort());
    expect(keysOf(es.Roadmap.items)).toEqual([...ROADMAP_MILESTONE_IDS].sort());
    expect(keysOf(es.Roadmap.statuses)).toEqual([...ROADMAP_STATUSES].sort());
  });

  it('cada plataforma tiene nombre y nota', () => {
    expect(keysOf(es.Download.platforms)).toEqual(PLATFORMS.map((platform) => platform.id).sort());
  });

  it('capacidades, «lo que no hacemos» y flujos tienen texto', () => {
    expect(keysOf(es.Home.capabilities.items)).toEqual([...CAPABILITY_IDS].sort());
    expect(keysOf(es.Home.nonGoals.items)).toEqual([...NON_GOAL_IDS].sort());
    expect(keysOf(es.HowItWorks.flows.items)).toEqual([...FLOW_IDS].sort());
  });
});

describe('seguridad', () => {
  it('cada afirmación tiene texto y una sola definición', () => {
    expect(CLAIMS.map((claim) => claim.id)).toEqual([...CLAIM_IDS]);
    expect(keysOf(es.Security.claims.items)).toEqual([...CLAIM_IDS].sort());
  });

  it('la tabla de residencia cubre todos los datos, piezas y modos', () => {
    expect(keysOf(es.Security.residency.kinds)).toEqual([...DATA_KINDS].sort());
    expect(keysOf(es.Security.residency.modes)).toEqual([...RESIDENCY_MODES].sort());
    for (const kind of DATA_KINDS) {
      expect(keysOf(DATA_RESIDENCY[kind])).toEqual([...DATA_LOCATIONS].sort());
    }
  });

  it('ninguna contraseña ni secreto se guarda en el navegador ni sin cifrar en el relay', () => {
    for (const kind of ['passwords', 'totpSecrets', 'passkeyKeys', 'workspaceKeys'] as const) {
      expect(DATA_RESIDENCY[kind].browser, kind).not.toBe('stored');
      expect(DATA_RESIDENCY[kind].relay, kind).toBe('sealed');
    }
  });
});
