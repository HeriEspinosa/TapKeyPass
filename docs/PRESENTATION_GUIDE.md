# Guía de Presentación en Vivo y Narración IA — TapKeyPass

**Autor:** Ing. Heri Espinosa  
**Reproductor público:** `docs/presentacion/index.html` (abre con doble clic vía `file://`, sin servidor)  
**Vista del presentador (Teleprompter):** pulsa `P` desde el reproductor (o abre `docs/presentacion/presenter.html`)

---

## 1. Controles de Teclado

| Tecla | Ventana del Público | Vista del Presentador |
| :--- | :--- | :--- |
| `→` / `Av Pág` | Revelar siguiente punto, siguiente paso o «¿Tienen preguntas?» | Mismo avance sincronizado |
| `←` / `Re Pág` | Retroceder / repetir el paso actual | Mismo retroceso sincronizado |
| `Espacio` / `K` | Pausar / reanudar | Pausar / reanudar estado |
| `Inicio` | Volver al inicio de la sección actual | Volver al inicio de la sección |
| `G` | Abrir agenda y saltar a cualquier sección | Abrir agenda del presentador |
| `F` | Pantalla completa | — |
| `P` | Abrir vista del presentador | — |
| `+` / `-` | — | Ajustar tamaño de letra (`85 %` a `175 %`, por defecto `115 %`) |
| `T` | — | Alternar tema oscuro / claro (persistido en `localStorage`) |

---

## 2. Tabla de Secciones y Flujos

| ID | Módulo | Título | Flujo | Duración estimada |
| :---: | :--- | :--- | :--- | :---: |
| `00` | Apertura | TapKeyPass en una mirada | *(Sin flujo — apertura directa)* | 3 min |
| `01` | App Móvil | Bóveda móvil, catálogo de servicios y 2FA TOTP | Seguridad en el dispositivo y emparejamiento post-cuántico | 4 min |
| `02` | Criptografía PQ-E2EE | Emparejamiento QR híbrido ML-KEM-1024 + X25519 | Seguridad en el dispositivo y emparejamiento post-cuántico *(cierra con preguntas)* | 5 min |
| `03` | Extensión MV3 | Detección visual DOM/Shadow DOM y llenado en un toque | Operación diaria en el navegador y defensa anti-phishing | 5 min |
| `04` | Defensa en Profundidad | Anti-phishing, anti-replay y resiliencia MV3 | Operación diaria en el navegador y defensa anti-phishing *(cierra con preguntas)* | 4 min |
| `05` | Operación y DevOps | Respaldos `.tkpv`, despliegue TLS 1.3 y CI/CD | Operación, respaldos y despliegue en producción *(cierra con preguntas)* | 4 min |
| `06` | Cierre | Resumen y próximos pasos | Cierre y próximos pasos *(cierra con preguntas)* | 2 min |

**Duración total estimada de exposición (sin preguntas):** **27 minutos**.

---

## 3. Generación de Audio con Qwen3-TTS-12Hz-1.7B-Base

El manifiesto sincronizado vive en `tools/tts/scenes_manifest.json` y se procesa mediante `tools/tts/generate_narration.py`:

```powershell
# 1. Verificar el manifiesto de escenas sin GPU
python tools/tts/generate_narration.py --dry-run

# 2. Generar pistas WAV por escena con clonación de voz
python tools/tts/generate_narration.py --ref-audio ruta\voz.wav --ref-text "Texto exacto de la grabación de referencia."
```

---

**Documentado por Ing. Heri Espinosa.**
