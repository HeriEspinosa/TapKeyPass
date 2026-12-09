/**
 * Lógica pura de navegación UMD para la Demo Guiada TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Compatible con apertura directa `file://` (sin módulos ES) y con pruebas unitarias Node/Vitest.
 * Reglas de navegación garantizadas:
 * - En lámina (`reading`), revela los puntos de uno en uno y luego el mensaje clave.
 * - En ejemplo guiado (`demo`), avanza paso por paso y se detiene al final de cada paso.
 * - «¿Tienen preguntas?» (`questions`) aparece ÚNICAMENTE al cerrar la última sección de un flujo.
 * - Una sección sin `flow` (como la apertura) nunca abre «¿Tienen preguntas?».
 */
(function initNavUmd(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TapKeyPassNav = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createNavFactory() {
  /**
   * Determina si la sección en `sectionIndex` es la última consecutiva de su flujo.
   */
  function isFlowEnd(sections, sectionIndex) {
    const current = sections[sectionIndex];
    if (!current || !current.flow) {
      return false;
    }
    const next = sections[sectionIndex + 1];
    return !next || next.flow !== current.flow;
  }

  /**
   * Recolecta el resumen y las preguntas frecuentes verificadas de todo el flujo que cierra.
   */
  function collectFlowSummary(sections, sectionIndex) {
    const current = sections[sectionIndex];
    if (!current || !current.flow) {
      return { flowName: '', sectionTitles: [], facts: [], faq: [] };
    }
    const flowName = current.flow;
    let start = sectionIndex;
    while (start > 0 && sections[start - 1] && sections[start - 1].flow === flowName) {
      start -= 1;
    }

    const sectionTitles = [];
    const facts = [];
    const faq = [];

    for (let i = start; i <= sectionIndex; i += 1) {
      const sec = sections[i];
      if (!sec) {
        continue;
      }
      sectionTitles.push(`${sec.id} · ${sec.title}`);
      if (sec.reading && Array.isArray(sec.reading.facts)) {
        for (const f of sec.reading.facts) {
          facts.push(f);
        }
      }
      if (sec.reading && Array.isArray(sec.reading.faq)) {
        for (const item of sec.reading.faq) {
          faq.push(item);
        }
      }
    }

    return { flowName, sectionTitles, facts, faq };
  }

  /**
   * Estado inicial de la presentación (sección 0, modo lámina, primer punto visible).
   */
  function createInitialState(sections) {
    return {
      sectionIndex: 0,
      mode: 'reading', // 'reading' | 'demo' | 'questions' | 'finished'
      pointIndex: 0,
      stepIndex: 0,
      totalSections: sections.length,
    };
  }

  /**
   * Calcula la transición exacta al pulsar "Seguir" (→ / Av Pág).
   */
  function stepForward(sections, state) {
    const section = sections[state.sectionIndex];
    if (!section) {
      return { ...state, mode: 'finished' };
    }

    const points = (section.reading && section.reading.points) || [];
    const totalReadingClicks = points.length + (section.reading && section.reading.message ? 1 : 0);
    const demoSteps = Array.isArray(section.steps) ? section.steps : [];

    if (state.mode === 'reading') {
      if (state.pointIndex + 1 < totalReadingClicks) {
        return { ...state, pointIndex: state.pointIndex + 1 };
      }
      if (demoSteps.length > 0) {
        return { ...state, mode: 'demo', stepIndex: 0 };
      }
      if (isFlowEnd(sections, state.sectionIndex)) {
        return { ...state, mode: 'questions' };
      }
      return goToSection(sections, state.sectionIndex + 1);
    }

    if (state.mode === 'demo') {
      if (state.stepIndex + 1 < demoSteps.length) {
        return { ...state, stepIndex: state.stepIndex + 1 };
      }
      if (isFlowEnd(sections, state.sectionIndex)) {
        return { ...state, mode: 'questions' };
      }
      return goToSection(sections, state.sectionIndex + 1);
    }

    if (state.mode === 'questions') {
      return goToSection(sections, state.sectionIndex + 1);
    }

    return state;
  }

  /**
   * Calcula la transición exacta al pulsar "Atrás / Repetir" (← / Re Pág).
   */
  function stepBackward(sections, state) {
    const section = sections[state.sectionIndex];
    if (!section) {
      return createInitialState(sections);
    }

    const points = (section.reading && section.reading.points) || [];
    const totalReadingClicks = points.length + (section.reading && section.reading.message ? 1 : 0);
    const demoSteps = Array.isArray(section.steps) ? section.steps : [];

    if (state.mode === 'finished') {
      return goToSection(sections, Math.max(0, sections.length - 1));
    }

    if (state.mode === 'questions') {
      if (demoSteps.length > 0) {
        return { ...state, mode: 'demo', stepIndex: demoSteps.length - 1 };
      }
      return { ...state, mode: 'reading', pointIndex: Math.max(0, totalReadingClicks - 1) };
    }

    if (state.mode === 'demo') {
      if (state.stepIndex > 0) {
        return { ...state, stepIndex: state.stepIndex - 1 };
      }
      return { ...state, mode: 'reading', pointIndex: Math.max(0, totalReadingClicks - 1) };
    }

    if (state.mode === 'reading') {
      if (state.pointIndex > 0) {
        return { ...state, pointIndex: state.pointIndex - 1 };
      }
      if (state.sectionIndex > 0) {
        return goToSection(sections, state.sectionIndex - 1);
      }
    }

    return state;
  }

  /**
   * Salta directamente al inicio (lámina) de una sección por índice.
   */
  function goToSection(sections, targetIndex) {
    if (targetIndex >= sections.length) {
      return {
        sectionIndex: Math.max(0, sections.length - 1),
        mode: 'finished',
        pointIndex: 0,
        stepIndex: 0,
        totalSections: sections.length,
      };
    }
    const clamped = Math.max(0, targetIndex);
    return {
      sectionIndex: clamped,
      mode: 'reading',
      pointIndex: 0,
      stepIndex: 0,
      totalSections: sections.length,
    };
  }

  /**
   * Estima la duración hablada en milisegundos basada en sílabas españolas aproximadas.
   */
  function estimateSpeechMs(text, paceFactor) {
    const factor = typeof paceFactor === 'number' && paceFactor > 0 ? paceFactor : 1.15;
    if (!text || typeof text !== 'string') {
      return 1200;
    }
    const tokens = text.trim().split(/\s+/);
    let syllables = 0;
    for (const token of tokens) {
      if (/^\d+$/.test(token)) {
        syllables += token.length * 2;
      } else if (/^[A-Z]{2,4}$/.test(token)) {
        syllables += token.length * 1.5;
      } else {
        const groups = token.match(/[aeiouáéíóúü]+/gi);
        syllables += groups ? Math.max(1, groups.length) : 1;
      }
    }
    return Math.max(1500, Math.round((syllables / 5.8) * factor * 1000));
  }

  return {
    isFlowEnd,
    collectFlowSummary,
    createInitialState,
    stepForward,
    stepBackward,
    goToSection,
    estimateSpeechMs,
  };
});
