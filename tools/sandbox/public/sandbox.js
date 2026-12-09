/**
 * Monitor de eventos DOM del Sandbox de pruebas TapKeyPass.
 * Autor: Ing. Heri Espinosa
 * Registra cada evento nativo (`focus`, `input`, `change`, `blur`) para demostrar compatibilidad SPA.
 */
(function initSandboxMonitor() {
  const logList = document.getElementById('event-log');

  function pushLog(message) {
    if (!logList) {
      return;
    }
    const li = document.createElement('li');
    const stamp = new Date().toISOString().slice(11, 23);
    li.textContent = `[${stamp}] ${message}`;
    logList.prepend(li);
  }

  function attachInputTelemetry(inputEl, label) {
    for (const evtName of ['focus', 'input', 'change', 'blur']) {
      inputEl.addEventListener(evtName, () => {
        const masked = inputEl.type === 'password' ? `len=${inputEl.value.length}` : inputEl.value;
        pushLog(`${label} -> ${evtName} (${masked})`);
      });
    }
  }

  document.querySelectorAll('input').forEach((inputEl) => {
    attachInputTelemetry(inputEl, inputEl.id || inputEl.name || inputEl.type);
  });

  // Web Component Shadow DOM para el escenario `/shadow-dom`
  const shadowHost = document.getElementById('shadow-login-host');
  if (shadowHost) {
    const shadow = shadowHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        form { display: flex; flex-direction: column; gap: 0.9rem; }
        label { font-size: 0.82rem; font-weight: 700; color: #94a3b8; display: block; margin-bottom: 0.3rem; }
        input {
          width: 100%; min-height: 44px; padding: 0.65rem 0.85rem;
          border-radius: 0.65rem; border: 1px solid #253659;
          background: #0b1120; color: #f8fafc; font-size: 0.95rem; box-sizing: border-box;
        }
        button {
          min-height: 44px; border: none; border-radius: 0.7rem;
          background: #0d9488; color: #ffffff; font-weight: 700; cursor: pointer;
        }
      </style>
      <form id="shadow-form">
        <div>
          <label for="shadow-email">Correo dentro de Shadow DOM</label>
          <input id="shadow-email" name="email" type="email" autocomplete="username" value="viejo-shadow@ejemplo.test" />
        </div>
        <div>
          <label for="shadow-password">Contraseña dentro de Shadow DOM</label>
          <input id="shadow-password" name="password" type="password" autocomplete="current-password" value="vieja-shadow" />
        </div>
        <button type="submit">Acceder (Shadow DOM)</button>
      </form>
    `;
    shadow.querySelectorAll('input').forEach((inputEl) => {
      attachInputTelemetry(inputEl, `shadow:${inputEl.id}`);
    });
    const shadowForm = shadow.getElementById('shadow-form');
    shadowForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      pushLog('Formulario Shadow DOM enviado (simulado).');
    });
  }

  document.querySelectorAll('form').forEach((formEl) => {
    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      pushLog(`Formulario "${formEl.id || 'principal'}" validado localmente.`);
    });
  });
})();
