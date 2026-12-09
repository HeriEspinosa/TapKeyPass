/**
 * Controlador UMD de la ventana del público para la Demo Guiada TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Se abre directamente por `file://` con doble clic y sincroniza su estado con la
 * vista del presentador mediante `postMessage` verificando `event.source`.
 */
(function initAudiencePlayer() {
  const Nav = window.TapKeyPassNav;
  const Deck = window.DECK;
  if (!Nav || !Deck || !Array.isArray(Deck.sections)) {
    return;
  }

  let state = Nav.createInitialState(Deck.sections);
  let paused = false;
  let presenterWindow = null;

  const stageEl = document.getElementById('stage');
  const sectionIdEl = document.getElementById('section-id');
  const sectionModuleEl = document.getElementById('section-module');
  const topbarProgressEl = document.getElementById('topbar-progress');
  const stepIndicatorEl = document.getElementById('step-indicator');
  const agendaOverlayEl = document.getElementById('agenda-overlay');
  const agendaListEl = document.getElementById('agenda-list');

  function publishToPresenter() {
    if (!presenterWindow || presenterWindow.closed) {
      return;
    }
    presenterWindow.postMessage(
      {
        type: 'TKP_DECK_SYNC',
        state,
        paused,
        timestamp: Date.now(),
      },
      '*',
    );
  }

  function renderAgenda() {
    if (!agendaListEl) {
      return;
    }
    agendaListEl.textContent = '';
    Deck.sections.forEach((sec, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agenda-item-btn' + (idx === state.sectionIndex ? ' is-active' : '');
      btn.textContent = `${sec.id} · ${sec.title}`;
      const meta = document.createElement('span');
      meta.textContent = sec.flow ? sec.flow : 'Apertura';
      btn.appendChild(meta);
      btn.addEventListener('click', () => {
        state = Nav.goToSection(Deck.sections, idx);
        paused = false;
        closeAgenda();
        render();
      });
      li.appendChild(btn);
      agendaListEl.appendChild(li);
    });
  }

  function openAgenda() {
    renderAgenda();
    if (agendaOverlayEl) {
      agendaOverlayEl.hidden = false;
    }
  }

  function closeAgenda() {
    if (agendaOverlayEl) {
      agendaOverlayEl.hidden = true;
    }
  }

  function render() {
    const section = Deck.sections[state.sectionIndex];
    if (!section || !stageEl) {
      return;
    }

    if (sectionIdEl) sectionIdEl.textContent = section.id;
    if (sectionModuleEl) sectionModuleEl.textContent = section.module;
    if (topbarProgressEl) {
      topbarProgressEl.textContent = `Sección ${state.sectionIndex + 1} de ${Deck.sections.length}`;
    }

    stageEl.textContent = '';

    if (state.mode === 'finished') {
      const card = document.createElement('section');
      card.className = 'questions-card';
      const title = document.createElement('h1');
      title.className = 'slide-title';
      title.textContent = 'Fin de la presentación';
      const sub = document.createElement('p');
      sub.textContent = `${Deck.title} · ${Deck.author}`;
      card.appendChild(title);
      card.appendChild(sub);
      stageEl.appendChild(card);
      if (stepIndicatorEl) stepIndicatorEl.textContent = 'Presentación completada';
      publishToPresenter();
      return;
    }

    if (state.mode === 'reading') {
      const kicker = document.createElement('p');
      kicker.className = 'slide-kicker';
      kicker.textContent = `${section.id} · ${section.title}`;

      const h1 = document.createElement('h1');
      h1.className = 'slide-title';
      h1.textContent = section.reading.title;

      const ul = document.createElement('ul');
      ul.className = 'points-list';

      section.reading.points.forEach((pt, idx) => {
        const li = document.createElement('li');
        li.className = 'point-item';
        if (idx > state.pointIndex) {
          li.classList.add('is-hidden');
        } else if (idx === state.pointIndex) {
          li.classList.add('is-current');
        }
        li.textContent = pt.text;
        ul.appendChild(li);
      });

      stageEl.appendChild(kicker);
      stageEl.appendChild(h1);
      stageEl.appendChild(ul);

      if (section.reading.message && state.pointIndex >= section.reading.points.length) {
        const msg = document.createElement('p');
        msg.className = 'key-message';
        msg.textContent = section.reading.message;
        stageEl.appendChild(msg);
      }

      if (stepIndicatorEl) {
        const total = section.reading.points.length + (section.reading.message ? 1 : 0);
        stepIndicatorEl.textContent = `Lámina · Punto ${Math.min(state.pointIndex + 1, total)} de ${total}`;
      }
      publishToPresenter();
      return;
    }

    if (state.mode === 'demo') {
      const step = section.steps[state.stepIndex];
      if (!step) {
        return;
      }

      const card = document.createElement('section');
      card.className = 'demo-card';

      const badge = document.createElement('span');
      badge.className = 'demo-badge';
      badge.textContent = step.visualBadge;

      const note = document.createElement('p');
      note.className = 'demo-note';
      note.textContent = `En pantalla: ${step.note}`;

      const title = document.createElement('h1');
      title.className = 'slide-title';
      title.textContent = step.visualTitle;

      const list = document.createElement('ul');
      list.className = 'demo-visual-list';
      for (const line of step.visualLines) {
        const li = document.createElement('li');
        li.textContent = line;
        list.appendChild(li);
      }

      card.appendChild(badge);
      card.appendChild(note);
      card.appendChild(title);
      card.appendChild(list);
      stageEl.appendChild(card);

      if (stepIndicatorEl) {
        stepIndicatorEl.textContent = `PASO ${state.stepIndex + 1}/${section.steps.length} · ${step.title}`;
      }
      publishToPresenter();
      return;
    }

    if (state.mode === 'questions') {
      const summary = Nav.collectFlowSummary(Deck.sections, state.sectionIndex);
      const card = document.createElement('section');
      card.className = 'questions-card';

      const flowLabel = document.createElement('p');
      flowLabel.className = 'questions-flow';
      flowLabel.textContent = `Cierre de flujo: ${summary.flowName}`;

      const title = document.createElement('h1');
      title.className = 'slide-title';
      title.textContent = '¿Tienen preguntas?';

      const ul = document.createElement('ul');
      ul.className = 'questions-summary';
      for (const secTitle of summary.sectionTitles) {
        const li = document.createElement('li');
        li.textContent = `• ${secTitle}`;
        ul.appendChild(li);
      }

      card.appendChild(flowLabel);
      card.appendChild(title);
      card.appendChild(ul);
      stageEl.appendChild(card);

      if (stepIndicatorEl) {
        stepIndicatorEl.textContent = `Preguntas del flujo · ${summary.flowName}`;
      }
      publishToPresenter();
    }
  }

  function advance() {
    paused = false;
    state = Nav.stepForward(Deck.sections, state);
    render();
  }

  function goBack() {
    paused = false;
    state = Nav.stepBackward(Deck.sections, state);
    render();
  }

  function returnToSlideStart() {
    paused = false;
    state = Nav.goToSection(Deck.sections, state.sectionIndex);
    render();
  }

  function openPresenter() {
    presenterWindow = window.open(
      './presenter.html',
      'TapKeyPassPresenterView',
      'width=1280,height=820',
    );
    setTimeout(publishToPresenter, 350);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }

  window.addEventListener('message', (event) => {
    if (!presenterWindow || event.source !== presenterWindow) {
      return;
    }
    const data = event.data;
    if (!data || typeof data !== 'object') {
      return;
    }
    if (data.type === 'TKP_PRESENTER_CMD') {
      if (data.cmd === 'next') advance();
      else if (data.cmd === 'prev') goBack();
      else if (data.cmd === 'home') returnToSlideStart();
      else if (data.cmd === 'toggle_pause') {
        paused = !paused;
        publishToPresenter();
      } else if (data.cmd === 'goto' && typeof data.sectionIndex === 'number') {
        state = Nav.goToSection(Deck.sections, data.sectionIndex);
        paused = false;
        render();
      } else if (data.cmd === 'request_sync') {
        publishToPresenter();
      }
    }
  });

  document.getElementById('btn-next')?.addEventListener('click', advance);
  document.getElementById('btn-prev')?.addEventListener('click', goBack);
  document.getElementById('btn-home')?.addEventListener('click', returnToSlideStart);
  document.getElementById('btn-agenda')?.addEventListener('click', openAgenda);
  document.getElementById('btn-close-agenda')?.addEventListener('click', closeAgenda);
  document.getElementById('btn-presenter')?.addEventListener('click', openPresenter);
  document.getElementById('btn-fullscreen')?.addEventListener('click', toggleFullscreen);

  document.addEventListener('keydown', (event) => {
    if (agendaOverlayEl && !agendaOverlayEl.hidden) {
      if (event.key === 'Escape') {
        closeAgenda();
      }
      return;
    }

    switch (event.key) {
      case 'ArrowRight':
      case 'PageDown':
        event.preventDefault();
        advance();
        break;
      case 'ArrowLeft':
      case 'PageUp':
        event.preventDefault();
        goBack();
        break;
      case ' ':
      case 'k':
      case 'K':
        event.preventDefault();
        paused = !paused;
        publishToPresenter();
        break;
      case 'Home':
        event.preventDefault();
        returnToSlideStart();
        break;
      case 'g':
      case 'G':
        event.preventDefault();
        openAgenda();
        break;
      case 'f':
      case 'F':
        event.preventDefault();
        toggleFullscreen();
        break;
      case 'p':
      case 'P':
        event.preventDefault();
        openPresenter();
        break;
    }
  });

  setInterval(publishToPresenter, 1000);
  render();
})();
