/**
 * Controlador UMD de la Vista del Presentador (Teleprompter sincronizado) para TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * - Valida `event.source === window.opener` en `postMessage`.
 * - Desplaza únicamente el contenedor interno (`scrollWithin` con `getBoundingClientRect`,
 *   jamás `scrollIntoView`) para mantener cabecera y pie siempre visibles.
 * - Persiste escala de fuente (85 % – 175 %, defecto 115 %) y tema (oscuro/claro) en `localStorage`.
 */
(function initPresenterView() {
  const Nav = window.TapKeyPassNav;
  const Deck = window.DECK;
  if (!Nav || !Deck || !Array.isArray(Deck.sections)) {
    return;
  }

  const STORAGE_SCALE_KEY = 'tkp_presenter_scale';
  const STORAGE_THEME_KEY = 'tkp_presenter_theme';

  let state = Nav.createInitialState(Deck.sections);
  let paused = false;
  let lastSectionIndex = 0;
  const presentationStartedAt = Date.now();
  let sectionStartedAt = Date.now();

  let scalePct = clampScale(Number(safeReadStorage(STORAGE_SCALE_KEY) || '115'));
  let theme = safeReadStorage(STORAGE_THEME_KEY) === 'light' ? 'light' : 'dark';

  const sectionIdEl = document.getElementById('p-section-id');
  const sectionTitleEl = document.getElementById('p-section-title');
  const statusEl = document.getElementById('p-status');
  const totalTimerEl = document.getElementById('p-total-timer');
  const sectionTimerEl = document.getElementById('p-section-timer');
  const clockEl = document.getElementById('p-clock');
  const fontPctEl = document.getElementById('p-font-pct');
  const cueEl = document.getElementById('p-cue');
  const scriptScrollEl = document.getElementById('p-script-scroll');
  const nextPreviewEl = document.getElementById('p-next-preview');
  const factsEl = document.getElementById('p-facts');
  const faqHeadingEl = document.getElementById('p-faq-heading');
  const faqScrollEl = document.getElementById('p-faq-scroll');
  const progressEl = document.getElementById('p-progress');
  const agendaOverlayEl = document.getElementById('p-agenda-overlay');
  const agendaListEl = document.getElementById('p-agenda-list');

  function safeReadStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeWriteStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Algunos navegadores restringen localStorage en modos privados extremos.
    }
  }

  function clampScale(val) {
    if (!Number.isFinite(val)) return 115;
    return Math.max(85, Math.min(175, Math.round(val / 5) * 5));
  }

  function applyPreferences() {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty('--presenter-scale', `${scalePct}%`);
    if (fontPctEl) fontPctEl.textContent = `${scalePct}%`;
    safeWriteStorage(STORAGE_SCALE_KEY, String(scalePct));
    safeWriteStorage(STORAGE_THEME_KEY, theme);
  }

  /**
   * Desplaza únicamente el contenedor de guion manteniendo la tarjeta activa visible
   * sin provocar saltos en toda la ventana (nunca usa `scrollIntoView`).
   */
  function scrollWithin(container, target) {
    if (!container || !target) {
      return;
    }
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const deltaTop = tRect.top - cRect.top - 16;
    const deltaBottom = tRect.bottom - cRect.bottom + 16;

    if (deltaTop < 0) {
      container.scrollTop += deltaTop;
    } else if (deltaBottom > 0) {
      container.scrollTop += deltaBottom;
    }
  }

  function formatMmSs(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function updateTimers() {
    const now = Date.now();
    if (totalTimerEl) totalTimerEl.textContent = formatMmSs(now - presentationStartedAt);
    if (sectionTimerEl) sectionTimerEl.textContent = formatMmSs(now - sectionStartedAt);
    if (clockEl) {
      const d = new Date(now);
      clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }

  function sendCommand(cmd, extra) {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'TKP_PRESENTER_CMD', cmd, ...(extra || {}) }, '*');
      return;
    }
    // Modo independiente si el presentador se abrió directamente sin ventana del público
    if (cmd === 'next') state = Nav.stepForward(Deck.sections, state);
    else if (cmd === 'prev') state = Nav.stepBackward(Deck.sections, state);
    else if (cmd === 'home') state = Nav.goToSection(Deck.sections, state.sectionIndex);
    else if (cmd === 'toggle_pause') paused = !paused;
    else if (cmd === 'goto' && typeof extra?.sectionIndex === 'number') {
      state = Nav.goToSection(Deck.sections, extra.sectionIndex);
    }
    render();
  }

  function renderAgenda() {
    if (!agendaListEl) return;
    agendaListEl.textContent = '';
    Deck.sections.forEach((sec, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agenda-item-btn' + (idx === state.sectionIndex ? ' is-active' : '');
      btn.textContent = `${sec.id} · ${sec.title}`;
      btn.addEventListener('click', () => {
        if (agendaOverlayEl) agendaOverlayEl.hidden = true;
        sendCommand('goto', { sectionIndex: idx });
      });
      li.appendChild(btn);
      agendaListEl.appendChild(li);
    });
  }

  function describeNextState() {
    const next = Nav.stepForward(Deck.sections, state);
    const nextSec = Deck.sections[next.sectionIndex];
    if (!nextSec || next.mode === 'finished') {
      return 'Fin de la presentación.';
    }
    if (next.mode === 'questions') {
      return `Lámina «¿Tienen preguntas?» — Flujo: ${nextSec.flow}`;
    }
    if (next.mode === 'demo') {
      const st = nextSec.steps[next.stepIndex];
      return st ? `Paso ${next.stepIndex + 1}: ${st.title} — ${st.lines[0] || ''}` : '';
    }
    if (next.mode === 'reading') {
      const pt = nextSec.reading.points[next.pointIndex];
      if (pt) return `${nextSec.id} · Punto ${next.pointIndex + 1}: ${pt.text}`;
      return `${nextSec.id} · Mensaje clave: ${nextSec.reading.message}`;
    }
    return '';
  }

  function render() {
    if (state.sectionIndex !== lastSectionIndex) {
      lastSectionIndex = state.sectionIndex;
      sectionStartedAt = Date.now();
    }

    const section = Deck.sections[state.sectionIndex];
    if (!section) return;

    if (sectionIdEl) sectionIdEl.textContent = section.id;
    if (sectionTitleEl) sectionTitleEl.textContent = section.title;
    if (progressEl) {
      progressEl.textContent = `Sección ${state.sectionIndex + 1} de ${Deck.sections.length}`;
    }
    if (statusEl) {
      statusEl.textContent = paused
        ? 'En pausa'
        : state.mode === 'demo'
          ? 'Paso guiado'
          : 'Detenido';
    }
    if (nextPreviewEl) {
      nextPreviewEl.textContent = describeNextState();
    }

    // Teleprompter principal
    if (scriptScrollEl) {
      scriptScrollEl.textContent = '';
      let activeCard = null;

      if (state.mode === 'reading') {
        if (cueEl) {
          cueEl.textContent = paused
            ? 'Pausado por usted. Espacio para continuar.'
            : 'Explique este punto. Con → aparece el siguiente.';
        }

        section.reading.points.forEach((pt, idx) => {
          const card = document.createElement('article');
          card.className = 'script-card' + (idx === state.pointIndex ? ' is-active' : '');
          const lbl = document.createElement('span');
          lbl.className = 'script-point-label';
          lbl.textContent = `Punto ${idx + 1} · En pantalla: ${pt.text}`;
          const body = document.createElement('p');
          body.textContent = pt.say;
          card.appendChild(lbl);
          card.appendChild(body);
          scriptScrollEl.appendChild(card);
          if (idx === state.pointIndex) activeCard = card;
        });

        if (section.reading.message) {
          const msgCard = document.createElement('article');
          const isMsgActive = state.pointIndex >= section.reading.points.length;
          msgCard.className = 'script-card' + (isMsgActive ? ' is-active' : '');
          const lbl = document.createElement('span');
          lbl.className = 'script-point-label';
          lbl.textContent = 'Mensaje clave de cierre de lámina';
          const body = document.createElement('p');
          body.textContent = section.reading.message;
          msgCard.appendChild(lbl);
          msgCard.appendChild(body);
          scriptScrollEl.appendChild(msgCard);
          if (isMsgActive) activeCard = msgCard;
        }
      } else if (state.mode === 'demo') {
        const step = section.steps[state.stepIndex];
        if (cueEl) {
          cueEl.textContent = paused
            ? 'Pausado por usted. Espacio para continuar.'
            : 'Fin del paso. Termine la explicación y pulse →.';
        }
        if (step) {
          const card = document.createElement('article');
          card.className = 'script-card is-active';
          const lbl = document.createElement('span');
          lbl.className = 'script-point-label';
          lbl.textContent = `PASO ${state.stepIndex + 1}/${section.steps.length} · En pantalla: ${step.note}`;
          card.appendChild(lbl);
          for (const line of step.lines) {
            const p = document.createElement('p');
            p.textContent = line;
            card.appendChild(p);
          }
          scriptScrollEl.appendChild(card);
          activeCard = card;
        }
      } else if (state.mode === 'questions') {
        const summary = Nav.collectFlowSummary(Deck.sections, state.sectionIndex);
        if (cueEl) {
          cueEl.textContent = `Cierre de flujo «${summary.flowName}». Atienda preguntas y pulse → para continuar.`;
        }
        const card = document.createElement('article');
        card.className = 'script-card is-active';
        const lbl = document.createElement('span');
        lbl.className = 'script-point-label';
        lbl.textContent = `Resumen del flujo: ${summary.flowName}`;
        const p = document.createElement('p');
        p.textContent = `Hemos completado: ${summary.sectionTitles.join(' · ')}. ¿Tienen alguna pregunta sobre este flujo?`;
        card.appendChild(lbl);
        card.appendChild(p);
        scriptScrollEl.appendChild(card);
        activeCard = card;
      }

      if (activeCard) {
        scrollWithin(scriptScrollEl, activeCard);
      }
    }

    // Datos clave y FAQ (en modo `questions` consolida todo el flujo)
    const flowSummary =
      state.mode === 'questions' ? Nav.collectFlowSummary(Deck.sections, state.sectionIndex) : null;
    const facts = flowSummary ? flowSummary.facts : section.reading.facts || [];
    const faqs = flowSummary ? flowSummary.faq : section.reading.faq || [];

    if (factsEl) {
      factsEl.textContent = '';
      for (const f of facts) {
        const li = document.createElement('li');
        li.textContent = f;
        factsEl.appendChild(li);
      }
    }

    if (faqHeadingEl) {
      faqHeadingEl.textContent = flowSummary
        ? `Preguntas del flujo (${faqs.length})`
        : `Preguntas probables (${faqs.length})`;
    }

    if (faqScrollEl) {
      faqScrollEl.textContent = '';
      if (faqs.length === 0) {
        const empty = document.createElement('p');
        empty.textContent = 'Las preguntas consolidadas aparecerán al cerrar este flujo.';
        faqScrollEl.appendChild(empty);
      } else {
        for (const item of faqs) {
          const box = document.createElement('div');
          box.className = 'faq-item';
          const q = document.createElement('p');
          q.className = 'faq-q';
          q.textContent = item.q;
          const a = document.createElement('p');
          a.className = 'faq-a';
          a.textContent = item.a;
          box.appendChild(q);
          box.appendChild(a);
          faqScrollEl.appendChild(box);
        }
      }
    }
  }

  window.addEventListener('message', (event) => {
    if (window.opener && event.source !== window.opener) {
      return;
    }
    const data = event.data;
    if (!data || typeof data !== 'object' || data.type !== 'TKP_DECK_SYNC') {
      return;
    }
    state = data.state;
    paused = Boolean(data.paused);
    render();
  });

  document.getElementById('p-next')?.addEventListener('click', () => sendCommand('next'));
  document.getElementById('p-prev')?.addEventListener('click', () => sendCommand('prev'));
  document.getElementById('p-home')?.addEventListener('click', () => sendCommand('home'));
  document.getElementById('p-pause')?.addEventListener('click', () => sendCommand('toggle_pause'));
  document.getElementById('p-font-up')?.addEventListener('click', () => {
    scalePct = clampScale(scalePct + 10);
    applyPreferences();
  });
  document.getElementById('p-font-down')?.addEventListener('click', () => {
    scalePct = clampScale(scalePct - 10);
    applyPreferences();
  });
  document.getElementById('p-theme')?.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyPreferences();
  });
  document.getElementById('p-agenda')?.addEventListener('click', () => {
    renderAgenda();
    if (agendaOverlayEl) agendaOverlayEl.hidden = false;
  });
  document.getElementById('p-close-agenda')?.addEventListener('click', () => {
    if (agendaOverlayEl) agendaOverlayEl.hidden = true;
  });

  document.addEventListener('keydown', (event) => {
    if (agendaOverlayEl && !agendaOverlayEl.hidden) {
      if (event.key === 'Escape') agendaOverlayEl.hidden = true;
      return;
    }
    switch (event.key) {
      case 'ArrowRight':
      case 'PageDown':
        event.preventDefault();
        sendCommand('next');
        break;
      case 'ArrowLeft':
      case 'PageUp':
        event.preventDefault();
        sendCommand('prev');
        break;
      case ' ':
      case 'k':
      case 'K':
        event.preventDefault();
        sendCommand('toggle_pause');
        break;
      case '+':
      case '=':
        scalePct = clampScale(scalePct + 10);
        applyPreferences();
        break;
      case '-':
      case '_':
        scalePct = clampScale(scalePct - 10);
        applyPreferences();
        break;
      case 't':
      case 'T':
        theme = theme === 'dark' ? 'light' : 'dark';
        applyPreferences();
        break;
      case 'g':
      case 'G':
        renderAgenda();
        if (agendaOverlayEl) agendaOverlayEl.hidden = false;
        break;
    }
  });

  applyPreferences();
  updateTimers();
  setInterval(updateTimers, 1000);
  sendCommand('request_sync');
  render();
})();
