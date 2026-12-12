/**
 * Pruebas unitarias de la lógica pura de navegación (`docs/presentacion/nav.js`).
 * Autor: Ing. Heri Espinosa
 */

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface NavModule {
  isFlowEnd: (sections: unknown[], idx: number) => boolean;
  collectFlowSummary: (
    sections: unknown[],
    idx: number,
  ) => { flowName: string; sectionTitles: string[]; facts: string[]; faq: { q: string; a: string }[] };
  createInitialState: (sections: unknown[]) => {
    sectionIndex: number;
    mode: string;
    pointIndex: number;
    stepIndex: number;
    totalSections: number;
  };
  stepForward: (sections: unknown[], state: ReturnType<NavModule['createInitialState']>) => ReturnType<NavModule['createInitialState']>;
  stepBackward: (sections: unknown[], state: ReturnType<NavModule['createInitialState']>) => ReturnType<NavModule['createInitialState']>;
  estimateSpeechMs: (text: string, paceFactor?: number) => number;
}

const require = createRequire(import.meta.url);
const nav = require(resolve(import.meta.dirname, '../../../../docs/presentacion/nav.js')) as NavModule;

describe('Demo Guiada — Lógica pura de navegación UMD (nav.js)', () => {
  const sampleSections = [
    {
      id: '00',
      title: 'Apertura',
      flow: null,
      reading: {
        title: 'Inicio',
        points: [{ text: 'P1', say: 'S1' }],
        message: 'Mensaje apertura',
        facts: ['F0'],
        faq: [],
      },
      steps: [],
    },
    {
      id: '01',
      title: 'Parte 1',
      flow: 'Flujo A',
      reading: {
        title: 'L1',
        points: [{ text: 'P1', say: 'S1' }],
        message: 'M1',
        facts: ['F1'],
        faq: [{ q: 'Q1', a: 'A1' }],
      },
      steps: [{ title: 'Paso 1' }],
    },
    {
      id: '02',
      title: 'Parte 2',
      flow: 'Flujo A',
      reading: {
        title: 'L2',
        points: [{ text: 'P2', say: 'S2' }],
        message: 'M2',
        facts: ['F2'],
        faq: [{ q: 'Q2', a: 'A2' }],
      },
      steps: [],
    },
  ];

  it('nunca abre «¿Tienen preguntas?» en secciones sin flujo ni en secciones intermedias de un flujo', () => {
    expect(nav.isFlowEnd(sampleSections, 0)).toBe(false);
    expect(nav.isFlowEnd(sampleSections, 1)).toBe(false);
    expect(nav.isFlowEnd(sampleSections, 2)).toBe(true);
  });

  it('revela punto por punto, avanza al demo, abre preguntas solo al final del flujo y permite retroceder', () => {
    let state = nav.createInitialState(sampleSections);
    expect(state).toMatchObject({ sectionIndex: 0, mode: 'reading', pointIndex: 0 });

    // Mensaje clave de la apertura
    state = nav.stepForward(sampleSections, state);
    expect(state).toMatchObject({ sectionIndex: 0, mode: 'reading', pointIndex: 1 });

    // Como apertura no tiene flujo ni demo, pasa directo a sección 01 (sin preguntas)
    state = nav.stepForward(sampleSections, state);
    expect(state).toMatchObject({ sectionIndex: 1, mode: 'reading', pointIndex: 0 });

    // Punto -> mensaje -> demo paso 0
    state = nav.stepForward(sampleSections, state);
    state = nav.stepForward(sampleSections, state);
    expect(state).toMatchObject({ sectionIndex: 1, mode: 'demo', stepIndex: 0 });

    // Sección 01 no cierra Flujo A, así que salta directo a sección 02
    state = nav.stepForward(sampleSections, state);
    expect(state).toMatchObject({ sectionIndex: 2, mode: 'reading', pointIndex: 0 });

    // Sección 02 sí cierra Flujo A -> abre «¿Tienen preguntas?»
    state = nav.stepForward(sampleSections, state);
    state = nav.stepForward(sampleSections, state);
    expect(state).toMatchObject({ sectionIndex: 2, mode: 'questions' });

    // Retroceso desde preguntas vuelve al último estado de la sección 02
    const prev = nav.stepBackward(sampleSections, state);
    expect(prev).toMatchObject({ sectionIndex: 2, mode: 'reading', pointIndex: 1 });

    const summary = nav.collectFlowSummary(sampleSections, 2);
    expect(summary.flowName).toBe('Flujo A');
    expect(summary.sectionTitles).toEqual(['01 · Parte 1', '02 · Parte 2']);
    expect(summary.faq).toHaveLength(2);
  });

  it('estima duración hablada positiva y proporcional al texto', () => {
    const shortMs = nav.estimateSpeechMs('Hola');
    const longMs = nav.estimateSpeechMs(
      'TapKeyPass utiliza criptografía híbrida post-cuántica con ML-KEM-1024 y X25519 para proteger cada sesión.',
    );
    expect(shortMs).toBeGreaterThanOrEqual(1500);
    expect(longMs).toBeGreaterThan(shortMs);
  });
});
