# TapKeyPass

> **Gestor y sincronizador de credenciales con cifrado híbrido post-cuántico de extremo a extremo (PQ-E2EE): App Móvil React Native (Expo) + Extensión de Navegador Manifest V3 + Servidor Relay Zero-Knowledge.**

**Autor:** Ing. Heri Espinosa  
**Licencia:** [AGPL-3.0-or-later](LICENSE) — código abierto; quien ofrezca una versión modificada, incluso como servicio en red, debe publicar su código.  
**Stack principal:** TypeScript estricto · pnpm Workspaces + Turborepo · `@noble/post-quantum` (`ML-KEM-1024` / `ML-KEM-768`) · `@noble/curves` (`X25519`) · `@noble/ciphers` (`XChaCha20-Poly1305` / `AES-256-GCM`) · `@noble/hashes` (`Argon2id` / `HKDF-SHA256`) · Fastify 5 + WebSockets · Chrome Manifest V3 + React 19 + Tailwind CSS v4 · Next.js 16 (App Router) + next-intl + Serwist (sitio público) · React Native + Expo SDK 58 + Expo Router · Zod · Vitest · Tokens de diseño DTCG propios (`@tapkeypass/design-tokens`, WCAG AA)

**Marca:** Dirección B · «Llave» — *tu teléfono es la llave*. Ver [design-app/BRAND.md](design-app/BRAND.md).

---

## 1. Visión General

**TapKeyPass** elimina el riesgo de guardar contraseñas en texto plano en navegadores de escritorio o sincronizarlas a través de nubes que pueden descifrar tus datos. Tus credenciales permanecen cifradas en tu teléfono móvil bajo protección de hardware (**Keychain / Keystore + Biometría**). Cuando deseas iniciar sesión o registrarte en una página web:

1. Abres la extensión **TapKeyPass** en el navegador y pulsas **«Detectar y resaltar campos»**.
2. La extensión localiza automáticamente los campos de usuario/correo y contraseña (incluso dentro de **Shadow DOM**), los marca con un badge temporal no intrusivo y notifica por túnel cifrado a tu teléfono.
3. En la app móvil, tocas la cuenta correspondiente (por ejemplo *AWS*, *GitHub*, *Outlook*, *Facebook* o *Google*) y confirmas con tu biometría.
4. La credencial viaja cifrada extremo a extremo (**ML-KEM-1024 + X25519 + XChaCha20-Poly1305**) a través del servidor relay en menos de **300 ms**.
5. La extensión verifica el origen (protección **anti-phishing**), valida la frescura y unicidad del mensaje (**anti-replay**), limpia cualquier texto previo en los inputs, inyecta las credenciales mediante el descriptor nativo `HTMLInputElement.prototype.value` (compatible con React, Vue, Angular y Web Components) y limpia los secretos de memoria al instante.

**Bóveda v2 (Fase 3):** los secretos se organizan en **espacios** (por ejemplo «Personal» y uno por cliente), cada uno con su propia clave de cifrado. Además de cuentas web con TOTP, la bóveda guarda **notas seguras** y **secretos de API**. La pestaña **Salud** puntúa la bóveda de 0 a 100 en el propio teléfono y, si el usuario lo pide, comprueba filtraciones enviando solo 5 caracteres del hash de cada contraseña.

**Buzón cifrado y recuperación (Fase 4a):** el relay suma un **buzón** en PostgreSQL que guarda sobres sellados que no puede leer, con caducidad de 14 días. Así, una revocación hecha con el navegador cerrado llega igual. Con un **código de 24 palabras** el usuario puede recuperar su bóveda en un teléfono nuevo; la copia en el relay está cifrada y el relay no puede abrirla. Los avisos push son opcionales y no llevan contenido.

**Varios teléfonos y espacios compartidos (Fase 4b):** la misma bóveda puede vivir en varios teléfonos o tabletas. El teléfono nuevo escanea un QR del que ya tiene la bóveda, los dos muestran el mismo código de seguridad y, al aprobar con biometría, el nuevo recibe todo cifrado. Desde ahí cada cambio viaja por el buzón. Un espacio (por ejemplo, el de un cliente) también se puede compartir con otra persona como **editor** o **lector**; al sacar a alguien, la clave del espacio se renueva.

**Autocompletado avanzado y Firefox (Fase 5a):** si escribes a mano un acceso en una página, TapKeyPass ofrece **guardarlo en el teléfono** (con biometría y sin que la contraseña toque el disco del navegador). El teléfono también envía el **código 2FA** vigente al campo de la página, solo si el sitio coincide, y puede **crear cuentas** con una contraseña generada por él. Para rellenar hay un botón propio dentro de los campos, el atajo **Alt+Shift+K** y el menú contextual; la activación permanente es opcional y se concede sitio por sitio. La misma extensión se genera para **Firefox** y pasa la validación oficial de Mozilla (`web-ext lint`).

**Llaves de acceso con el teléfono (Fase 5b):** si el usuario lo activa, el teléfono actúa como autenticador WebAuthn: crea las llaves de acceso (passkeys) de los sitios, las guarda cifradas en la bóveda y firma los inicios de sesión con biometría. La clave privada nunca sale del teléfono y la firma solo se hace tras comprobar que el sitio corresponde a la página abierta. Si el teléfono no está o el usuario prefiere otro método, el navegador usa el suyo.

**Sitio público (Fase 6):** `apps/web` presenta el producto en español e inglés: portada, cómo funciona, seguridad (imprimible como PDF), planes, empresas, preguntas frecuentes, roadmap, descargas, prensa y legal. Es estático, instalable como PWA, no usa cookies ni analítica y cada afirmación de seguridad enlaza al código y a la prueba que la demuestra; una prueba automática falla si alguna de esas rutas desaparece. Cada página pasa axe-core (WCAG 2.1 AA) en modo claro, y las principales también en modo oscuro.

**Planes y políticas del relay (Fase 7a):** la matriz de planes (Gratis, Plus, Equipos, Enterprise) vive en `@tapkeypass/shared-types` y es la misma que muestra el sitio y que aplica el relay. El relay limita por plan solo lo que consume infraestructura (sincronía entre teléfonos, espacios compartidos y recuperación en línea) y nunca impide revocar un dispositivo ni recuperar o borrar tus datos. Quien instala su propio relay puede exigir, con variables `RELAY_POLICY_*`, aprobación de dispositivos nuevos, redes permitidas, franja horaria, máximo de dispositivos, cifrado ML-KEM-1024 obligatorio y un bloqueo automático más corto en el teléfono. Una API de administración opcional (`/v1/admin/devices`) permite aprobar y revocar dispositivos.

**Organizaciones (Fase 7b):** una empresa o agencia crea su organización en el relay, con su plan. Cada persona se une desde su teléfono con un código de invitación de un solo uso, que además aprueba el dispositivo. Después, el teléfono suma a la persona sus navegadores (por el canal en vivo cifrado) y sus teléfonos vinculados (por sobre sellado) con una atestación firmada que el otro dispositivo acepta con su propia firma. Hay cuatro roles (dueño, administrador, miembro y lector), el plan Gratis limita a 1 navegador + 1 teléfono por persona, y cada cambio queda en un registro de auditoría encadenado con SHA-256. El relay sigue sin ver contraseñas ni contenido: solo agrupa dispositivos por persona.

**Consola de administración con SSO (Fase 7c):** `apps/console` es una aplicación web aparte (no es el sitio público) donde las personas de la empresa entran con su cuenta corporativa (OIDC: Microsoft Entra ID, Google Workspace, Okta, Keycloak…) para gestionar miembros e invitaciones y revisar la auditoría. El operador decide por organización qué correos verificados o grupos entran y con qué rol (`admin` o `auditor` de solo lectura). La consola nunca guarda el token del operador: entrega el ID token al relay, que lo verifica y lo canjea por una sesión propia de una hora. Además, la auditoría ya no depende de lo que el relay diga de sí mismo: la consola la recalcula por su cuenta, permite descargar **puntos de control** y comprobarlos después, y el teléfono de dueños y administradores actúa como **testigo** que avisa si el relay reescribe o borra algo ya visto.

---

## 2. Estructura del Monorepo

```text
Tap_key_pass/
├── packages/
│   ├── shared-types/      # Contratos TypeScript estrictos, entidades, catálogo de servicios, anti-phishing y esquemas Zod
│   ├── shared-crypto/     # Motor híbrido post-cuántico con agilidad criptográfica: ML-KEM-1024/768 + X25519, HKDF, XChaCha20-Poly1305, Argon2id, QR y Anti-Replay
│   └── design-tokens/     # Tokens DTCG de la marca: tokens.css (extensión/web), tema TS (móvil) y auditoría de contraste WCAG AA
├── apps/
│   ├── relay-server/      # Servidor Relay WebSocket Zero-Knowledge (Fastify 5 + Helmet + Rate Limit + Pino redaction)
│   │   └── prisma/        # Esquema y migraciones del buzón cifrado (PostgreSQL 17, Prisma 7)
│   ├── extension/         # Extensión Chrome/Edge/Brave Manifest V3 (Vite 8 + React 19 + Tailwind 4 + SW resiliente + Content Script)
│   ├── mobile/            # App Móvil React Native Expo SDK 58 (Expo Router, FlashList, Biometría, SecureStore, QR Camera, .tkpv)
│   ├── web/               # Sitio público Next.js 16 (App Router, next-intl es/en, Serwist PWA, Tailwind 4, SSG)
│   └── console/           # Consola de administración Next.js 16 con servidor (SSO OIDC, MUI 9, CSP con nonce)
├── design-app/            # Referencia de diseño: BRAND.md y logos SVG fuente (design-app/logo/)
├── tools/brand/           # Generador de iconos PNG (extensión, app y PWA) a partir de los SVG de la marca
├── tools/release/         # Publicación: SBOM CycloneDX con control de licencias y ZIP reproducible de la extensión
├── docs/
│   ├── ARCHITECTURE.md    # Arquitectura Clean/Hexagonal y diagramas Mermaid
│   ├── TECHNICAL.md       # Protocolo PQ-E2EE, decisiones ADRs, OWASP Top 10/MASVS y escalabilidad
│   ├── USER_MANUAL.md     # Manual paso a paso para usuario final y solución de problemas
│   ├── LOCAL_TESTING.md   # Guía de pruebas locales de todo el sistema antes de desplegar
│   ├── THREAT_MODEL.md    # Modelo de amenazas STRIDE y alcance sugerido de la auditoría externa
│   ├── CLAIMS.md          # Afirmaciones públicas de seguridad con su código, prueba y forma de comprobarlas
│   ├── LAUNCH_KIT.md      # Mensajes, textos de presentación, piezas gráficas y calendario de lanzamiento
│   ├── store/             # Fichas para Chrome Web Store, Edge, AMO, Google Play y App Store
│   └── VIDEO_SCRIPT_TTS.md# Guion narrativo estructurado para grabación con IA (Qwen3-TTS-12Hz-1.7B-Base)
├── SECURITY.md            # Cómo reportar fallos de seguridad (respuesta en 48–72 h)
├── CONTRIBUTING.md        # Cómo contribuir; CLA.md: acuerdo de licencia de contribución (borrador)
├── LICENSE                # Texto oficial de la GNU AGPL v3
├── .env.example           # Plantilla de variables de entorno sin secretos
└── package.json           # Scripts de orquestación Turborepo
```

---

## 3. Instalación y Ejecución Local

### Requisitos previos

- **Node.js** `>= 22.0.0` (probado en `v24.14.1`)
- **pnpm** `>= 10.0.0` (probado en `12.11.2`)
- Navegador compatible con **Manifest V3** (Chrome, Edge o Brave)
- **Expo Go** o emulador iOS/Android para ejecutar la app móvil

### Paso 1: Instalar dependencias y configurar entorno

```powershell
pnpm install
Copy-Item .env.example .env
```

### Paso 2: Compilar paquetes y generar la extensión MV3

```powershell
pnpm build
```

La extensión compilada lista para cargar en el navegador quedará generada en `apps/extension/dist/`.

### Paso 3: Iniciar el servidor Relay Zero-Knowledge

```powershell
pnpm dev:relay
```

Comprueba salud en `http://127.0.0.1:8787/health`.

**Importante:** `pnpm dev:relay` **no lee el archivo `.env`**. Solo ve las variables de la sesión de PowerShell (`$env:NOMBRE = "valor"`). El archivo `.env` lo usa Docker Compose.

Sin `DATABASE_URL`, el buzón funciona **en memoria** (se pierde al reiniciar) y `/health` responde `mailbox: "memory"`. Hay dos formas de tener un buzón persistente en local:

**Opción A — Relay completo en Docker (la más parecida a producción).** Define `POSTGRES_PASSWORD` en `.env` y ejecuta:

```powershell
docker compose up -d --build relay-server   # PostgreSQL + migraciones + relay en http://127.0.0.1:8787
```

Para que un teléfono de tu red lo alcance, cambia `RELAY_BIND_IP` a `0.0.0.0` en `.env`.

**Opción B — Relay en modo desarrollo con un PostgreSQL temporal.** El servicio `postgres` de `docker-compose.yml` no publica su puerto en tu equipo, a propósito (en producción la base de datos solo es accesible dentro de la red de Docker). Para desarrollo, usa un contenedor aparte:

```powershell
docker run -d --rm --name tkp-dev-pg -e POSTGRES_USER=tkp -e POSTGRES_PASSWORD=solo-desarrollo -e POSTGRES_DB=tkp_dev -p 55433:5432 postgres:17.11-alpine
$env:DATABASE_URL = "postgresql://tkp:solo-desarrollo@127.0.0.1:55433/tkp_dev"
pnpm --filter @tapkeypass/relay-server prisma:migrate:deploy
pnpm dev:relay   # /health → mailbox: "persistent"
```

`docker stop tkp-dev-pg` lo detiene y borra sus datos. La guía completa de pruebas locales está en [docs/LOCAL_TESTING.md](docs/LOCAL_TESTING.md).

### Paso 4: Cargar la extensión Manifest V3 en Chrome / Edge / Brave

1. Abre `chrome://extensions/`.
2. Activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona la carpeta `apps/extension/dist`.
4. Fija el ícono de **TapKeyPass** en la barra de herramientas.

**Firefox 142 o posterior:** ejecuta `pnpm --filter @tapkeypass/extension build:firefox`, abre `about:debugging` › **Este Firefox** › **Cargar complemento temporario** y elige `apps/extension/dist-firefox/manifest.json`.

### Paso 5: Iniciar la aplicación móvil Expo

```powershell
pnpm dev:mobile
```

> **Nota para pruebas con teléfono físico en red local:** sustituye `127.0.0.1` en la URL del relay por la dirección IP local de tu equipo (por ejemplo `ws://192.168.1.50:8787/ws`) y en producción utiliza siempre `wss://` sobre TLS 1.3.

### Paso 6: Abrir el sitio público (opcional)

```powershell
pnpm dev:web                                   # Desarrollo con recarga en caliente
pnpm --filter @tapkeypass/web build            # Build estático de producción
pnpm --filter @tapkeypass/web start            # Sirve el build en http://localhost:3000
```

Las variables `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL` y `NEXT_PUBLIC_SOURCE_URL` están documentadas en `.env.example`; para el sitio se copian a `apps/web/.env.local`. Sin correo, el sitio oculta el enlace de contacto. Sin URL de código, enlaza al repositorio oficial: la AGPL exige ofrecer siempre el código fuente.

### Paso 7: Abrir la consola de administración (opcional, organizaciones con SSO)

```powershell
Copy-Item apps/console/.env.example apps/console/.env.local   # Rellena el relay y tu proveedor OIDC
pnpm dev:console                                              # http://localhost:3200
```

Registra en tu proveedor de identidad la URL de retorno `<CONSOLE_PUBLIC_URL>/api/auth/callback` y enlaza la organización con `PUT /v1/admin/orgs/<orgId>/sso` (paso a paso en `docs/USER_MANUAL.md`, sección 9-quindecies).

---

## 4. Pruebas, Sandbox y Despliegue en Producción

### Comandos principales

```powershell
pnpm typecheck       # Verificación TypeScript estricta (cero `any`)
pnpm lint            # ESLint 10 + typescript-eslint + react-hooks
pnpm test            # Suite completa Vitest (cripto PQ, TOTP RFC 6238, relay E2E, DOM/Shadow DOM, móvil y nav.js)
# Con TEST_DATABASE_URL definido, la suite del buzón se repite contra PostgreSQL real
pnpm test:e2e        # E2E real en Chromium: extensión MV3 + Relay + Sandbox + Presentación + sitio público (axe-core WCAG AA)
pnpm dev:web         # Sitio público en http://localhost:3000 (redirige a /es o /en según el navegador)
pnpm sandbox         # Inicia el Sandbox interactivo local en http://127.0.0.1:4177/login (también /register, /shadow-dom, /phishing, /otp y, en http://localhost, /passkey)
pnpm build           # Compilación total de paquetes, servidor y extensión MV3
pnpm --filter @tapkeypass/extension build:firefox  # Versión para Firefox en apps/extension/dist-firefox
pnpm --filter @tapkeypass/extension lint:firefox   # Validación oficial de Mozilla (web-ext lint)
pnpm audit:security  # Auditoría de dependencias sin vulnerabilidades High/Critical
pnpm test:tools      # Pruebas de las herramientas de publicación (licencias y ZIP reproducible)
pnpm release:sbom    # SBOM CycloneDX por aplicación en release/sbom/ y control de licencias compatibles con la AGPL
pnpm release:extension          # ZIP de tienda (Chromium y Firefox) + SHA256SUMS en release/extension/
pnpm release:extension --check  # Vuelve a empaquetar y exige los mismos SHA-256 (reproducibilidad)
pnpm release:extension --release  # Exige el perfil de tienda (build con TKP_RELAY_URL, sin permisos hacia localhost)
pnpm release:version            # Misma versión (1.0.0) en todos los package.json, el manifiesto y la app móvil
$env:TKP_RELAY_URL="wss://relay.tudominio.com/ws"; pnpm build  # Extensión de tienda: relay público y sin permisos de sitio fijos
pnpm brand:assets    # Regenera los iconos PNG de la extensión, la app y la PWA desde design-app/logo/*.svg
pnpm brand:assets apps/web  # Solo los del sitio público (iconos PWA, favicon y logotipos de Prensa)
```

### Despliegue en producción con Docker + Caddy TLS 1.3 (`wss://`)

```powershell
# Levanta PostgreSQL, aplica las migraciones (servicio relay-migrate) y arranca el relay
# Desarrollo en contenedor local (puerto 8787)
docker compose up --build relay-server

# Producción con terminación TLS 1.3 automática vía Caddy
$env:RELAY_DOMAIN="relay.tudominio.com"
docker compose --profile tls up -d --build
```

### Empaquetado móvil nativo (EAS Build)

Perfiles configurados en `apps/mobile/eas.json` (`development`, `preview` APK y `production` AAB/iOS). En `production`, `app.config.ts` detiene la compilación si `EXPO_PUBLIC_RELAY_URL` no es `wss://` con un dominio público. El número de compilación lo lleva EAS (`appVersionSource: remote`):

```powershell
cd apps/mobile
npx eas build --profile preview --platform android
npx eas build --profile production --platform all
```

### Demo Guiada y Narración IA (Qwen3-TTS)

- **Presentación en vivo:** abre `docs/presentacion/index.html` con doble clic y presiona `P` para la vista del presentador tipo teleprompter.
- **Pipeline Qwen3-TTS:** valida o sintetiza las escenas con `python tools/tts/generate_narration.py --dry-run`.

---

## 5. Checklist de Seguridad Implementado

- [x] **Cifrado Híbrido Post-Cuántico (PQ-E2EE):** `ML-KEM-1024` (NIST FIPS 203, categoría 5; suite por defecto) o `ML-KEM-768` (compatibilidad) + `X25519` combinados con `HKDF-SHA256` con separación de subclaves por dirección.
- [x] **Agilidad criptográfica con protección anti-downgrade:** la suite KEM se fija en el QR (`a=`), se verifica en la oferta y la respuesta, y queda ligada al transcript y a la derivación HKDF (protocolo v2).
- [x] **La bóveda nunca viaja a la extensión:** el navegador solo recibe la credencial puntual autorizada con biometría.
- [x] **Pinning Anti-MITM en Código QR:** El QR incluye `pqHash = SHA-256(clave pública ML-KEM)` y TTL corto (90 s); cualquier sustitución de 1 byte en el relay aborta la sesión de inmediato.
- [x] **Dispositivos de confianza con identidad post-cuántica:** cada dispositivo tiene una identidad de firma híbrida `ML-DSA-87 + Ed25519` (ambas firmas obligatorias). Tras el QR, el usuario compara un código de seguridad de 30 dígitos y confirma en el teléfono; desde entonces el navegador se reconecta **sin QR** con ofertas y respuestas firmadas, claves efímeras nuevas en cada sesión y suite fijada (anti-downgrade).
- [x] **Custodia de la identidad de la extensión:** semilla cifrada con una `CryptoKey` AES-GCM **no extraíble** guardada en IndexedDB; `chrome.storage.local` solo contiene el texto cifrado y datos públicos.
- [x] **Revocación en ambos sentidos:** desvincular desde el navegador o el teléfono avisa al otro (`device_revoked`) y borra el vínculo.
- [x] **Privacidad en pantalla (móvil):** capturas y grabaciones bloqueadas, vista de apps recientes difuminada (iOS), contraseñas visibles solo tras biometría y ocultas de nuevo a los 30 s, y copia al portapapeles con borrado automático a los 30 s.
- [x] **Sin bypass de autenticación local:** un teléfono sin bloqueo de pantalla no puede abrir la bóveda (`DEVICE_NOT_SECURED`); sin biometría se usa el PIN del sistema.
- [x] **Cifrado Autenticado AEAD:** `XChaCha20-Poly1305` (nonce CSPRNG de 192 bits) con soporte `AES-256-GCM` y AAD obligatorio sobre `version`, `sessionId`, `msgId`, `timestamp`, `direction` y `algorithm`.
- [x] **Protección Anti-Replay:** Caché acotada de `msgId` únicos + ventana temporal estricta de `±30 s` que persiste ante hibernaciones del Service Worker MV3.
- [x] **Protección Anti-Phishing de Doble Capa:** Verificación normalizada de dominio registrable (`eTLD+1`) en el móvil, el Service Worker y el Content Script antes de escribir en cualquier `<input>`.
- [x] **Respaldos `.tkpv` con Argon2id:** KDF resistente a ataques con GPU/ASIC y salt aleatorio de 256 bits. Formatos v1 y v2, con el formato ligado al AAD.
- [x] **Jerarquía de claves de la bóveda v2:** Clave Raíz en Keychain/Keystore → una Clave de Espacio por espacio → cada elemento cifrado por separado con AAD `vaultId|itemId|workspaceId|revision`. Un **MAC de manifiesto** (HMAC-SHA256) detecta el borrado o la mezcla de piezas antes de descifrar.
- [x] **Migración verificada v1 → v2:** copia previa, verificación releyendo desde disco y reversión automática si algo falla.
- [x] **Salud de la bóveda sin red:** contraseñas débiles (zxcvbn es/en), reutilizadas, antiguas y cuentas sin 2FA; puntuación de 0 a 100.
- [x] **Filtraciones con anonimato k (opcional):** solo sale un prefijo SHA-1 de 5 caracteres, con relleno de respuesta; el resultado se guarda cifrado.
- [x] **Custodia Hardware en Móvil (OWASP MASVS):** Clave maestra de 256 bits únicamente en Keychain/Keystore (`expo-secure-store`), bóveda en disco siempre cifrada y bloqueo biométrico (`expo-local-authentication`).
- [x] **Principio de Privilegio Mínimo en MV3:** Permisos acotados (`activeTab`, `storage`, `scripting`), sin `<all_urls>`, sin `eval()` ni scripts remotos, claves efímeras únicamente en `chrome.storage.session` (RAM) y limpieza explícita de memoria tras inyectar.
- [x] **Buzón cifrado de conocimiento cero:** el relay guarda sobres sellados opacos (ML-KEM-1024 + X25519 → HKDF → XChaCha20-Poly1305, firmados con ML-DSA-87 + Ed25519) con caducidad de 14 días, cuota por destinatario y acuse por elemento. Verifica la firma del remitente antes de aceptar, pero no puede abrirlos.
- [x] **Claves KEM de buzón firmadas y rotadas:** cada dispositivo publica una clave de buzón firmada con su identidad, válida 30 días y renovada 7 días antes de caducar; la anterior se conserva para leer lo pendiente.
- [x] **Autenticación sin contraseñas:** reto de un solo uso (60 s) firmado con la identidad híbrida → token opaco de 15 min guardado como hash SHA-256. El relay responde igual a dispositivos desconocidos (sin oráculo de existencia).
- [x] **Kit de recuperación de 24 palabras (BIP-39, es/en):** Argon2id sobre el código envuelve la Clave Raíz; el relay solo guarda `SHA-256(authKey)` y responde el mismo 404 ante código erróneo o inexistente.
- [x] **Push sin contenido (opcional):** el aviso solo dice que hay algo nuevo; desactivado por defecto en el relay (`RELAY_PUSH_ENABLED=false`).
- [x] **Teléfonos vinculados sin cuenta ni contraseña:** QR con huella de identidad y código de un solo uso (prueba HMAC), código de seguridad comparado en las dos pantallas y aprobación con biometría. El relay no puede sustituir la identidad de ninguno de los dos.
- [x] **Espacios compartidos con roles firmados:** registro de miembros firmado por un dueño (ML-DSA-87 + Ed25519), roles `owner`/`editor`/`viewer` que aplica cada teléfono al recibir, y lotes cifrados con la Clave de Espacio dentro de sobres sellados. Sacar a un miembro rota la clave.
- [x] **Políticas de organización en el relay propio:** redes permitidas (CIDR, IPv4 e IPv6), franja horaria con zona IANA, aprobación de dispositivos, máximo de dispositivos y suite ML-KEM-1024 obligatoria. Una variable mal escrita detiene el arranque en lugar de ignorarse.
- [x] **IP real del cliente sin suplantación:** el relay solo acepta `X-Forwarded-For` de proxies de confianza (`RELAY_TRUSTED_PROXIES`, por defecto redes locales), así nadie puede falsear su IP para saltarse la lista de redes o el límite de tasa.
- [x] **Administración sin secretos en la configuración:** el entorno guarda solo el SHA-256 del token de administración, que se compara en tiempo constante; sin esa variable la API de administración no existe.
- [x] **El teléfono solo endurece:** la política del relay puede acortar el bloqueo automático, nunca alargarlo; un relay malicioso no puede relajar la seguridad del teléfono.
- [x] **Organizaciones sin apropiación de dispositivos:** unirse exige un código de un solo uso (el relay solo guarda su SHA-256) y la firma del teléfono. Sumar un navegador exige la atestación firmada por el teléfono del miembro **y** la firma del propio navegador. Ningún rol gestiona a otra organización (sin IDOR) y nadie puede dejarla sin dueño.
- [x] **Auditoría que delata alteraciones:** cada evento guarda el hash del anterior; alterar, borrar o reordenar uno rompe la cadena y `/audit/verify` señala dónde. Solo metadatos, sin contenido ni IPs.
- [x] **Consola con SSO sin secretos del operador:** el relay verifica el ID token (firma con las claves del proveedor, emisor, audiencia y menos de 5 minutos de antigüedad), no acepta el mismo token dos veces y recalcula el acceso en cada petición: quitar una concesión corta el acceso al momento. La consola solo guarda en una cookie `HttpOnly` el token opaco de su sesión.
- [x] **CSP estricta con nonce en la consola:** cada respuesta trae un nonce nuevo; solo se ejecutan los scripts y estilos que lo llevan (incluidos los de MUI). La e2e comprueba que el navegador no bloquea nada y que un cierre de sesión enviado desde otro sitio se rechaza.
- [x] **Auditoría anclada fuera del relay:** la consola recalcula la cadena por su cuenta, entrega puntos de control descargables y los comprueba; el teléfono de dueños y administradores guarda el último eslabón y avisa si el relay reescribe o recorta una historia ya vista.
- [x] **Paquetes de la extensión reproducibles:** ZIP sin compresión, con entradas ordenadas y fecha fija; el CI compila dos veces y exige el mismo SHA-256. Cualquiera puede comprobar que el paquete de la tienda sale de este código.
- [x] **SBOM y licencias (OWASP A06):** lista de materiales CycloneDX por aplicación; la publicación falla si una dependencia de producción no tiene licencia compatible con la AGPL.
- [x] **Paquetes firmados por el CI:** al empujar la etiqueta `v1.0.0`, `.github/workflows/release.yml` compila con el perfil de tienda, empaqueta dos veces, exige el mismo SHA-256 y firma cada ZIP, el `SHA256SUMS` y los SBOM con una atestación de procedencia (Sigstore, sin claves que custodiar). Se verifica con `gh attestation verify`.
- [x] **Versión de tienda sin permisos de desarrollo:** la extensión de tienda no declara permisos de sitio fijos y no puede compilarse contra un relay local ni sin TLS; la app móvil de producción tampoco.
- [x] **Derecho de supresión:** «Borrar mis datos del relay» en la app borra el respaldo en línea, los vínculos, la pertenencia a la organización y el registro del teléfono con su cuenta anónima. La página web `/legal/deletion` explica el proceso, también sin el teléfono.
- [x] **Divulgación responsable:** [SECURITY.md](SECURITY.md) y `/.well-known/security.txt` (RFC 9116) en el sitio, con respuesta en 48–72 horas y puerto seguro para la investigación de buena fe.
- [x] **Servidor Relay Zero-Knowledge Endurecido (OWASP Top 10):** `@fastify/helmet`, `@fastify/rate-limit`, límite de tamaño por trama, validación Zod en cada mensaje, máximo 2 participantes por sesión y redacción de campos sensibles en Pino.

---

## 6. Licencia, Precios y Publicación

### Licencia

TapKeyPass se publica bajo la **GNU Affero General Public License, versión 3 o posterior** ([LICENSE](LICENSE)). Las cinco aplicaciones muestran la licencia y un enlace al código fuente. El relay lo informa en `/health` (`license` y `source`).

Si publicas una versión modificada, apunta ese enlace a tu propio repositorio con estas variables (todas opcionales; por defecto, el repositorio oficial):

| Variable | Aplicación |
| :--- | :--- |
| `NEXT_PUBLIC_SOURCE_URL` | Sitio público |
| `CONSOLE_SOURCE_URL` | Consola |
| `RELAY_SOURCE_URL` | Relay |

La extensión y la app móvil se compilan con el enlace de `PROJECT.SOURCE_URL` (`packages/shared-types/src/common/project.ts`): una versión modificada cambia ese valor.

Las contribuciones requieren aceptar el acuerdo de contribución ([CLA.md](CLA.md), borrador para revisión legal). Ver [CONTRIBUTING.md](CONTRIBUTING.md).

### Precios y pagos configurables

Los precios y el proveedor de pagos **no están en el código**: viven en `apps/web/config/pricing.json`, validado con Zod al compilar el sitio. Un error en ese archivo detiene el build.

- **Moneda:** código ISO 4217 (`USD`, `MXN`, `EUR`…).
- **Proveedor:** `stripe`, `mercadopago`, `paddle`, `lemonsqueezy` o `null`.
- **Cada plan de pago** (`plus`, `teams`, `enterprise`) es `toBeAnnounced`, `contactSales` o `priced`, con hasta tres precios (`monthly`, `yearly`, `once`), opción por puesto y un enlace de pago alojado por el proveedor.
- Los enlaces de pago solo se aceptan si son `https` y pertenecen a un dominio del proveedor elegido.
- No hay webhooks: después de cobrar, quien opera el relay asigna el plan con la API de administración, o a todo un relay dedicado con `RELAY_DEFAULT_PLAN`.
- **Plus individual:** una compra de Plus es una organización de **una sola persona** (`PLAN_MEMBER_LIMITS`). El operador la crea con `POST /v1/admin/orgs` (`plan: "plus"` y `planExpiresAt`, el fin del periodo pagado), genera un código de dueño y se lo entrega a quien pagó, que lo usa en la app. Al caducar el periodo rige el plan por defecto del relay; renovar es mover `planExpiresAt` con `PUT /v1/admin/orgs/<orgId>`.
- **Equipos y Enterprise:** la misma organización, con tantas personas como se inviten.

El manual de usuario explica el procedimiento paso a paso (sección «Precios y pagos»).

### Publicar una versión (firmada por el CI)

Hasta la salida a producción, todo el proyecto es la versión **1.0.0** (`pnpm release:version` lo comprueba).

1. Una sola vez: crear la variable del repositorio `TKP_RELAY_URL` (GitHub → Settings → Secrets and variables → Actions → Variables) con el relay público, por ejemplo `wss://relay.tapkeypass.dev/ws`.
2. Crear y empujar la etiqueta: `git tag -a v1.0.0 -m "TapKeyPass 1.0.0"` y `git push origin v1.0.0`. Para probar el flujo antes, usar un candidato `v1.0.0-rc.1` (crea una pre-versión).
3. El flujo `.github/workflows/release.yml` comprueba la versión, compila con el perfil de tienda, pasa las pruebas y `web-ext lint`, genera los SBOM, empaqueta de forma reproducible, **firma** los paquetes (atestación de procedencia con Sigstore) y crea la versión de GitHub con los ZIP, `SHA256SUMS` y los SBOM.
4. Verificar cualquier archivo descargado: `gh attestation verify tapkeypass-extension-chromium-1.0.0.zip --repo HeriEspinosa/TapKeyPass`.
5. Enviar a las tiendas los ZIP de esa versión con las fichas de [docs/store/](docs/store/). La app móvil se compila con `eas build --profile production`.

---

## 7. Documentación Adicional

- [Marca y Guía de Estilo (design-app/BRAND.md)](design-app/BRAND.md)
- [Arquitectura del Sistema (docs/ARCHITECTURE.md)](docs/ARCHITECTURE.md)
- [Especificación Técnica y Seguridad (docs/TECHNICAL.md)](docs/TECHNICAL.md)
- [Manual de Usuario Final (docs/USER_MANUAL.md)](docs/USER_MANUAL.md)
- [Guía de Pruebas Locales antes de Producción (docs/LOCAL_TESTING.md)](docs/LOCAL_TESTING.md)
- [Política de Seguridad (SECURITY.md)](SECURITY.md)
- [Modelo de Amenazas STRIDE (docs/THREAT_MODEL.md)](docs/THREAT_MODEL.md)
- [Afirmaciones Verificables (docs/CLAIMS.md)](docs/CLAIMS.md)
- [Cómo Contribuir (CONTRIBUTING.md)](CONTRIBUTING.md) y [Acuerdo de Contribución (CLA.md)](CLA.md)
- [Fichas de Tiendas (docs/store/)](docs/store/) y [Kit de Lanzamiento (docs/LAUNCH_KIT.md)](docs/LAUNCH_KIT.md)
- [Guía de Presentación en Vivo y Teleprompter (docs/PRESENTATION_GUIDE.md)](docs/PRESENTATION_GUIDE.md)
- [Guion Narrativo para Video IA — Qwen3-TTS (docs/VIDEO_SCRIPT_TTS.md)](docs/VIDEO_SCRIPT_TTS.md)

---

**Desarrollado y firmado por Ing. Heri Espinosa.**
