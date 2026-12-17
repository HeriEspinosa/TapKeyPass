# Arquitectura del Sistema — TapKeyPass

**Autor:** Ing. Heri Espinosa  
**Versión:** 1.0.0  
**Estándar arquitectónico:** Clean Architecture + Puertos y Adaptadores (Hexagonal) en Monorepo `pnpm` + Turborepo

---

## 1. Visión General de Capas y Contextos Delimitados

TapKeyPass se organiza en cinco componentes independientes acoplados únicamente mediante contratos versionados (`@tapkeypass/shared-types`) y primitivas criptográficas auditadas (`@tapkeypass/shared-crypto`):

```mermaid
flowchart LR
    subgraph Mobile["App Móvil (React Native / Expo)"]
        MUI["Presentation (Expo Router + FlashList)"]
        MCORE["Core (VaultService + Ports)"]
        MINFRA["Infrastructure (SecureStore + Biometrics + File + WS)"]
        MUI --> MCORE
        MCORE --> MINFRA
    end

    subgraph Shared["Paquetes Compartidos (Puro TypeScript)"]
        ST["@tapkeypass/shared-types (Entidades + Zod + Anti-Phishing)"]
        SC["@tapkeypass/shared-crypto (ML-KEM-1024/768 + X25519 + XChaCha20 + Argon2id)"]
        DT["@tapkeypass/design-tokens (DTCG + WCAG AA)"]
        SC --> ST
    end

    subgraph Relay["Relay Server (Fastify 5 + WS)"]
        RCORE["Core (RelaySessionHub)"]
        RINFRA["Infrastructure (Fastify + Helmet + RateLimit + Pino)"]
        RINFRA --> RCORE
    end

    subgraph Extension["Extensión MV3 (Chrome / Edge / Brave)"]
        EPOP["Popup UI (React 19 + Tailwind v4)"]
        ESW["Service Worker MV3 (Backoff + storage.session)"]
        ECS["Content Script (DOM/Shadow DOM + Native Setter)"]
        EPOP <--> ESW
        ESW <--> ECS
    end

    MINFRA <== "WSS / PQ-E2EE (Ciphertext)" ==> RINFRA
    RINFRA <== "WSS / PQ-E2EE (Ciphertext)" ==> ESW
    MCORE --> SC
    ESW --> SC
    ECS --> ST
    RCORE --> ST
    EPOP --> DT
    ECS --> DT
    MUI --> DT
```

---

## 2. Separación de Responsabilidades por Capa

### 2.1. `@tapkeypass/shared-types` (Shared Kernel)
- **`src/core/`**: Entidades de negocio puras (`CredentialEntry`, `VaultDocument`, `EncryptedVaultBackup`) y catálogo vectorial `SERVICE_CATALOG`.
- **`src/protocol/`**: Esquemas Zod discriminados para mensajes del relay (`RelayClientMessage`, `RelayServerMessage`), handshake PQ (`HandshakePqOffer`, `HandshakePqAnswer`, `HandshakeConfirm`) y canal interno descifrado (`DecryptedChannelMessage`).
- **`src/common/`**: Constantes del protocolo, jerarquía de errores tipados (`TapKeyPassError`) y motor anti-phishing (`extractHostname`, `extractRegistrableDomain`, `evaluateDomainMatch`).

### 2.2. `@tapkeypass/shared-crypto` (Dominio Criptográfico Puro)
- **`src/core/`**: Utilidades binarias portables sin dependencia de `Buffer` de Node.js (`bytes.ts`), AEAD (`aead.ts`), derivación `Argon2id` y `HKDF-SHA256` (`kdf.ts`), e intercambio híbrido `ML-KEM + X25519` con patrón **Strategy** por suite (`hybrid-kem.ts`: `TKP-KEM1024-X25519` por defecto y `TKP-KEM768-X25519` por compatibilidad).
- **`src/protocol/`**: `AntiReplayGuard`, `pairing-qr.ts` (URI compacta `tkp://pair?...`), `SessionCryptoEngine` (cifrado direccional + serialización controlada para MV3) y `vault-cipher.ts` (cifrado local y respaldos `.tkpv`).

### 2.3. `apps/relay-server` (Transporte Zero-Knowledge)
- **`src/core/session-hub.ts`**: Lógica pura de salas efímeras (máximo 2 roles: `extension` y `mobile`), límite de tasa por socket, caché acotada de oferta PQ inicial y barrido por TTL. No importa Fastify ni `ws`.
- **`src/infrastructure/server.ts`**: Adaptador Fastify 5 con `@fastify/helmet`, `@fastify/rate-limit`, `@fastify/websocket`, validación de `Origin` y redacción automática de campos sensibles en Pino.
- **`src/core/mailbox/`** (Fase 4a): puertos de repositorio y `MailboxService` (registro, reto, depósito, recogida, acuse, purga y recuperación). No importa Prisma ni Fastify.
- **`src/infrastructure/mailbox/`**: repositorios Prisma 7 (PostgreSQL, adaptador `@prisma/adapter-pg`) y en memoria, rutas HTTP `/v1/*` y notificador Expo Push.

### 2.4. `apps/extension` (Cliente de Navegador Manifest V3)
- **`src/core/`**: `login-capture.ts` (lo escrito a mano al enviar un formulario), `page-prompts.ts` (botón en los campos y aviso de guardar, en shadow DOM cerrado), `page-text.ts` (textos es/en dentro de la página), `dom-detector.ts` (búsqueda recursiva en DOM y Shadow DOM abierto, incluido el campo de código 2FA), `dom-injector.ts` (overlay visual en Shadow DOM aislado, limpieza previa del input, setter nativo de `HTMLInputElement.prototype.value`, `_valueTracker` de React y verificación anti-phishing) e `internal-messages.ts`.
- **`src/infrastructure/`**:
  - `service-worker.ts`: **Raíz de composición**. Solo ensambla los componentes del directorio `sw/` y enruta los comandos del Popup validados con Zod.
  - `sw/state-repository.ts` (**Repository**): estado público del Popup, persistencia en `chrome.storage.session` (memoria volátil, nunca disco) validada con Zod al leerse, y URL del relay en `chrome.storage.local`.
  - `sw/relay-connection.ts`: WebSocket con heartbeat, reconexión con backoff exponencial + jitter e ignorado de eventos de sockets antiguos.
  - `sw/pairing-controller.ts`: QR post-cuántico, handshake mutuo, canal cifrado e hidratación tras la hibernación (una vez por ciclo de vida del Service Worker).
  - `sw/injection-controller.ts`: detección de campos, verificación anti-phishing en primera línea, retención máxima de 60 s de credenciales bloqueadas e `injection_ack`.
  - `sw/tab-gateway.ts` (**puerto `TabGateway`**): adaptador de `chrome.tabs` / `chrome.scripting`. `notifyContentScript` avisa sin inyectar nunca el script.
  - `sw/save-offer-controller.ts` (Fase 5): ofertas de guardado; la contraseña capturada vive solo en su memoria, como máximo 120 s.
  - `sw/site-access.ts` (Fase 5): registro dinámico del Content Script en los sitios que el usuario activó.
  - El Service Worker no construye textos: publica eventos tipados (`ExtensionEvent`) que el Popup traduce con i18n (es/en).
  - `content-script.ts`: Script IIFE autónomo inyectado bajo demanda mediante `chrome.scripting.executeScript` (sin solicitar `<all_urls>`), o registrado para los sitios activados por el usuario.
- **`scripts/build-firefox.mjs`**: genera `dist-firefox/` con el mismo código y el manifiesto para Firefox.
- **`src/components/`**: UI del Popup siguiendo **Atomic Design** (`atoms/`, `molecules/`, `organisms/`), Tailwind CSS v4 basado en CSS variables (cero estilos inline) y accesibilidad **WCAG AA**.

### 2.5. `apps/mobile` (Cliente Móvil React Native Expo)
- **`src/core/`**: `ports.ts` (`KeyringPort`, `EncryptedStoragePort`, `BiometricAuthPort`, `PasswordStrengthPort`, `BreachCheckPort`), `vault-health.ts` y `breach-scan.ts` (salud de la bóveda, módulos puros), `notices.ts` (avisos tipados `AppNotice` independientes del idioma; la interfaz los traduce con el hook `useNoticeText`), `vault-service.ts` (desbloqueo, CRUD cifrado, ranking inteligente por dominio del navegador, exportación/importación `.tkpv`), `captured-login.ts` (Fase 5: decide si una oferta del navegador crea, actualiza o no cambia nada) y `password-generator.ts` (CSPRNG sin sesgo de módulo).
- **`src/infrastructure/`**: Adaptadores nativos sobre `expo-crypto`, `expo-secure-store`, `expo-file-system`, `expo-local-authentication`, `expo-sharing`, `expo-document-picker` y `MobileRelaySyncClient`.
- **`app/`**: Rutas file-based con Expo Router (`(tabs)/index`, `(tabs)/health`, `(tabs)/scanner`, `(tabs)/sync`, `credential/new`, `credential/signup`, `credential/[id]`, `item/[id]`, `workspace/new`). La hoja global `SaveOfferSheet` se monta en el layout raíz.
- **Tema:** `src/common/tokens.ts` adapta `@tapkeypass/design-tokens` a React Native (un objeto congelado por esquema). Cada componente declara `createStyles(theme)` fuera del render y obtiene sus estilos con `useThemedStyles(createStyles)`; `useAppTheme()` sigue el modo claro u oscuro del sistema (`userInterfaceStyle: 'automatic'`).

### 2.6. `@tapkeypass/design-tokens` (Sistema de Diseño)
Fuente única de la marca para las tres apps. Nadie escribe colores a mano en los componentes.

```mermaid
flowchart LR
    SRC["tokens/*.tokens.json (DTCG)"] --> GEN["pnpm --filter @tapkeypass/design-tokens build"]
    GEN --> AUDIT{"Contraste WCAG AA (96 pares)"}
    AUDIT -- "falla" --> STOP["El build termina con error"]
    AUDIT -- "cumple" --> TS["src/generated/theme.ts (THEME)"]
    AUDIT -- "cumple" --> CSS["dist/tokens.css (--tkp-*)"]
    CSS --> EXT["Extensión: Tailwind v4 @theme inline"]
    CSS --> WEB["Sitio público: Tailwind v4 @theme inline"]
    TS --> WEBTS["Sitio público: manifiesto, theme-color, imagen OG y paleta de Prensa"]
    TS --> MOB["Móvil: useAppTheme / useThemedStyles"]
    TS --> PAGE["Content script: resaltados en la página"]
```

- **`src/core/`**: lector DTCG con resolución de alias y detección de ciclos (`dtcg.ts`), esquema Zod estricto del tema (`theme-schema.ts`), catálogo cerrado de nombres (`token-names.ts`), auditoría de contraste (`contrast.ts`) y emisores CSS/TypeScript (`emitters.ts`).
- **`src/infrastructure/token-source.ts`**: único punto que toca el disco; el núcleo recibe objetos ya parseados.
- **`src/cli/`**: `generate` (DTCG → `theme.ts`) y `emit-css` (tema compilado → `tokens.css`).
- **Variables CSS:** modo claro en `:root`, oscuro con `prefers-color-scheme: dark` o forzado con `data-theme="dark"`; las duraciones pasan a 0 ms con `prefers-reduced-motion`.
- **Assets:** los SVG de `design-app/logo/` son la fuente del logo; `pnpm brand:assets` (Playwright headless) genera los PNG de la extensión (16/32/48/128), del móvil (icono 1024, adaptativo y splash) y de la PWA del sitio (192, 512, maskable y apple-icon), y copia los SVG que el sitio sirve (favicon y logotipos de Prensa).

### 2.7. `apps/web` (Sitio Público)
Sitio de marketing y confianza en Next.js 16 (App Router), generado de forma estática en español e inglés. Sigue la misma separación por capas:

- **`src/core/`** (sin dependencias de framework): el contenido tipado del sitio. Mapa de páginas (`site-pages.ts`), planes y su matriz de funciones (`plans.ts`), preguntas (`faq.ts`), roadmap, plataformas, la tabla «dónde vive cada dato» (`data-residency.ts`) y las **afirmaciones verificables** con sus rutas de evidencia (`claims.ts`). Solo ids: los textos viven en i18n.
- **`src/common/`**: configuración validada con Zod (`config/site.ts`), i18n con next-intl (`i18n/`: enrutado sin cookies, carga de mensajes, tipado estricto de claves), SEO (`seo/`: metadatos, hreflang, sitemap y JSON-LD con escape anti-XSS), la geometría del isotipo y el tema (`theme/globals.css`, el puente de tokens a Tailwind).
- **`src/components/`**: Atomic Design. Átomos (isotipo, botón-enlace, etiqueta de estado, borde dentado de llave…), moléculas (encabezado de sección, tarjeta de plan, pregunta `<details>`, ilustración del toque…) y organismos (cabecera, menú móvil, pestañas ARIA, tablas comparativas, secciones de la portada).
- **`src/app/`**: rutas. `[locale]/` contiene todas las páginas; `serwist/[path]` compila el service worker; `sitemap.ts`, `robots.ts`, `manifest.ts` y `[locale]/og-image.png` generan los archivos de SEO y PWA.
- **`src/proxy.ts`**: el proxy de Next 16 (antes «middleware») que añade el idioma a las URL que no lo tienen.

---

## 3. Dispositivos de Confianza y Reconexión sin QR (Fase 2)

El QR solo se usa una vez por navegador. Después, ambos dispositivos se reconocen por su **identidad híbrida** (ML-DSA-87 + Ed25519) y se encuentran en un **canal estable** del relay.

```mermaid
sequenceDiagram
    actor User as Usuario
    participant Ext as Extensión (Service Worker)
    participant Relay as Relay (solo cifrado)
    participant Mob as Teléfono

    Note over Ext,Mob: 1. Primer emparejamiento (sala efímera del QR)
    Ext->>Relay: Oferta ML-KEM-1024 + X25519 (fijada por el QR)
    Mob->>Relay: Respuesta + confirmación HMAC
    Mob->>Ext: device_identity_announce (identidad del teléfono + channelId propuesto)
    Ext->>Mob: device_identity_announce (identidad de la extensión, mismo channelId)
    Ext-->>User: Muestra el código de seguridad (30 dígitos)
    Mob-->>User: Muestra el mismo código
    User->>Mob: «Los códigos coinciden»
    Mob->>Ext: device_trust_confirm (approved)
    Note over Ext,Mob: Ambos guardan el vínculo y salen de la sala del QR

    Note over Ext,Mob: 2. Cada reconexión (canal estable, sin QR)
    Mob->>Relay: join_session(channelId, mobile)
    Ext->>Relay: join_session(channelId, extension)
    Relay-->>Ext: El teléfono está presente
    Ext->>Mob: Oferta con par efímero NUEVO, firmada por la extensión
    Mob->>Mob: Verifica firma híbrida, canal, suite y antigüedad (≤ 2 min)
    Mob->>Ext: Respuesta firmada por el teléfono
    Ext->>Ext: Verifica la firma ANTES de decapsular
    Ext->>Mob: Confirmación HMAC → canal cifrado listo
```

**Piezas:**
- `packages/shared-crypto/src/core/identity.ts`: deriva ambas claves de una semilla de 32 bytes (HKDF), firma con separación de dominios y calcula el código de seguridad simétrico.
- `packages/shared-crypto/src/protocol/handshake-auth.ts` (patrón **Strategy**): `QrPinOfferVerifier` (primer emparejamiento), `IdentitySignatureOfferVerifier` (el teléfono valida al navegador) e `IdentitySignatureAnswerVerifier` (el navegador valida al teléfono). El motor de sesión no cambia: solo cambia quién autentica.
- `packages/shared-crypto/src/protocol/sealed-document.ts`: sellado genérico (AEAD + Zod + etiqueta AAD) para documentos pequeños en reposo.
- Extensión: `sw/identity-store.ts` (semilla cifrada con `CryptoKey` no extraíble en IndexedDB), `sw/trust-repository.ts` (teléfono de confianza en `chrome.storage.local`), `sw/device-label.ts` y la ceremonia en `sw/pairing-controller.ts`. Una sola oferta firmada sale cuando el teléfono está presente, para que nunca haya dos en vuelo.
- Móvil: `core/device-trust-service.ts` (identidad en Keychain/Keystore + lista sellada en disco), `core/auth-policy.ts`, `core/secure-clipboard.ts`; interfaz `SafetyCodeSheet` y `TrustedDevicesCard`.

---

## 4. Bóveda v2: Espacios, Jerarquía de Claves y Salud (Fase 3)

La bóveda deja de ser una lista de credenciales y pasa a organizarse en **espacios** (por ejemplo, «Personal» y uno por cada cliente). Cada elemento es de uno de tres tipos: **cuenta web** (`login`, con TOTP opcional), **nota segura** (`secure_note`) o **secreto de API** (`api_secret`).

### 4.1. Jerarquía de claves

```mermaid
flowchart TD
    KS["Keychain / Keystore"] --> ROOT["Clave Raíz (32 bytes)"]
    ROOT -- "AEAD, AAD ws-key|vaultId|wsId" --> WK1["Clave del espacio «Personal»"]
    ROOT -- "AEAD, AAD ws-key|vaultId|wsId" --> WK2["Clave del espacio «Cliente Acme»"]
    ROOT -- "HKDF → HMAC-SHA256" --> MAC["MAC del manifiesto"]
    WK1 -- "AEAD, AAD item|vaultId|itemId|wsId|revisión" --> I1["Cuentas, notas y secretos de «Personal»"]
    WK2 -- "AEAD, AAD item|vaultId|itemId|wsId|revisión" --> I2["Cuentas, notas y secretos de «Cliente Acme»"]
    MAC -. "cubre la lista completa de piezas cifradas" .-> I1
    MAC -. "cubre la lista completa de piezas cifradas" .-> I2
```

- **`packages/shared-types/src/core/vault-v2.ts`**: modelo Zod (`WorkspaceSchema`, unión discriminada `VaultItemSchema`, `VaultDocumentV2Schema` con integridad referencial) y la migración pura `migrateVaultV1ToV2`.
- **`packages/shared-crypto/src/protocol/vault-v2-cipher.ts`**: `WorkspaceKeyring` (llavero en memoria con `syncWith`, `rotate` y `zeroizeAll`), `sealVaultV2` y `unsealVaultV2`. Al abrir, primero se verifica el MAC del manifiesto en tiempo constante y solo después se descifra.
- **`packages/shared-crypto/src/core/password-range.ts`**: prefijo y sufijo SHA-1 para la consulta de filtraciones por rango.

### 4.2. Migración v1 → v2 al desbloquear

```mermaid
flowchart TD
    A["Desbloqueo biométrico"] --> B{"¿Quedó una copia previa?"}
    B -- "sí y la v2 abre" --> C["Borrar copia previa"]
    B -- "sí y la v2 no abre" --> D["Restaurar la v1 desde la copia"]
    B -- "no" --> E{"¿Formato del archivo?"}
    C --> E
    D --> E
    E -- "v2" --> OPEN["Abrir v2"]
    E -- "vacío" --> NEW["Crear bóveda v2 con espacio Personal"]
    E -- "v1" --> M1["Descifrar v1"]
    M1 --> M2["Guardar copia previa (sobre v1 intacto)"]
    M2 --> M3["Convertir al espacio Personal y sellar v2"]
    M3 --> M4["Releer desde disco, abrir y comparar contenido"]
    M4 -- "coincide" --> M5["Borrar copia previa"]
    M4 -- "no coincide o falla" --> M6["Restaurar v1 y avisar VAULT_MIGRATION_FAILED"]
```

### 4.3. Salud de la bóveda y filtraciones

- **`apps/mobile/src/core/vault-health.ts`** (puro): marca contraseñas filtradas, débiles (zxcvbn ≤ 2), reutilizadas (huella SHA-256 en memoria), con más de 365 días sin cambio y cuentas sin TOTP en servicios que ofrecen 2FA (`supports2fa` del catálogo). Calcula una puntuación de 0 a 100 y la lista de acciones por gravedad.
- **`apps/mobile/src/core/breach-scan.ts`**: consulta una sola vez por contraseña distinta, en serie, y conserva lo obtenido si el servicio falla.
- **Adaptadores:** `ZxcvbnStrengthAdapter` (diccionarios común, inglés y español, todo local) y `HibpRangeBreachAdapter` (solo envía 5 caracteres del hash, con `Add-Padding: true`, URL fija y tiempo límite de 10 s).
- **Interfaz:** selector de espacios en la bóveda y en el formulario, formularios por tipo, detalle de notas y secretos con revelado biométrico, pantalla «Nuevo espacio» y pestaña **Salud**.

---

## 4-bis. Buzón Cifrado, Recuperación y Avisos (Fase 4a)

El WebSocket solo sirve cuando los dos dispositivos están conectados a la vez. El **buzón** cubre el resto: un dispositivo deja un **sobre sellado** para otro y este lo recoge cuando vuelve. El relay guarda bytes que no puede leer.

### 4-bis.1. Capas

```mermaid
flowchart LR
    subgraph Cliente["Teléfono / extensión"]
        MDC["MailboxDeviceClient (shared-crypto)"] --> API["FetchMailboxApi (HTTP + Zod)"]
        MDC --> SEAL["sealEnvelope / openEnvelope"]
        MDC --> PK["Claves KEM de buzón (semillas en Keychain o selladas con AES-GCM)"]
    end
    API -- "HTTPS /v1/*" --> ROUTES["mailbox-routes.ts (Fastify)"]
    subgraph Relay["relay-server"]
        ROUTES --> SVC["MailboxService (core)"]
        SVC --> PORTS["Puertos de repositorio"]
        PORTS --> PRISMA["Prisma 7 → PostgreSQL"]
        PORTS --> MEM["Memoria (pruebas / sin DATABASE_URL)"]
        SVC --> PUSH["PushNotifierPort → Expo Push (sin contenido)"]
    end
```

### 4-bis.2. Revocación con el otro dispositivo desconectado

```mermaid
sequenceDiagram
    participant T as Teléfono
    participant R as Relay (buzón)
    participant E as Extensión (navegador cerrado)
    T->>R: POST /v1/auth/challenge
    R-->>T: reto de un solo uso (60 s)
    T->>R: POST /v1/auth/token (reto firmado ML-DSA-87 + Ed25519)
    R-->>T: token opaco (15 min)
    T->>R: GET /v1/devices/{extensión}/prekey
    R-->>T: clave KEM firmada por la extensión
    Note over T: Verifica la firma con la identidad de confianza y sella el aviso
    T->>R: POST /v1/mailbox (sobre sellado)
    Note over R: Comprueba remitente, frescura, firma y cuota. No puede abrirlo
    R-->>T: 202 Aceptado
    Note over E: El usuario vuelve a abrir el navegador
    E->>R: GET /v1/mailbox (con su token)
    R-->>E: sobres pendientes
    Note over E: Verifica firma, abre el sobre y comprueba que el remitente revoca su propio vínculo
    E->>R: POST /v1/mailbox/ack
    Note over E: Olvida el teléfono y vuelve a pedir QR
```

### 4-bis.3. Recuperación en un teléfono nuevo

```mermaid
flowchart TD
    W["24 palabras (BIP-39 es/en)"] --> ENT["Entropía de 256 bits"]
    ENT -- "HKDF" --> LOC["recoveryId + authKey"]
    W -- "Argon2id + salt" --> WK["Clave de envoltura"]
    LOC -- "POST /v1/recovery/fetch" --> BLOB["Copia cifrada en el relay"]
    BLOB --> UNWRAP["Desenvolver la Clave Raíz con WK"]
    WK --> UNWRAP
    UNWRAP --> CHECK["Abrir la bóveda v2 sellada (MAC del manifiesto)"]
    CHECK -- "válida" --> INSTALL["Guardar Raíz en Keychain/Keystore y la bóveda en disco"]
    CHECK -- "inválida" --> STOP["No se toca nada del teléfono"]
```

- **Móvil:** `RecoveryService` (core) activa, actualiza (5 s después de cada cambio de la bóveda), desactiva y restaura. `RecoveryKitCard` guía los tres pasos: crear, anotar y comprobar tres palabras al azar. La restauración vive en `app/recovery/restore.tsx`.
- **Extensión:** `SealedPrekeySeedStore` guarda las semillas de buzón cifradas con la misma `CryptoKey` no extraíble que protege la identidad. `PairingController` revisa el buzón al hidratarse y avisa por el buzón al desvincular.
- **Avisos:** `ExpoPushRegistrationAdapter` pide permiso y crea el canal Android `mailbox`. El aviso solo dispara `syncMailbox`; el contenido real siempre se recoge cifrado.

---

## 4-ter. Varios Teléfonos y Espacios Compartidos (Fase 4b)

Una sola pieza resuelve los dos casos: `VaultSyncService` (`apps/mobile/src/core/vault-sync-service.ts`). Usa el cliente del buzón para enviar sobres sellados y el `VaultService` para aplicar lo recibido en un solo sellado.

### 4-ter.1. Piezas

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Contratos | `packages/shared-types/src/protocol/vault-sync.ts` | Tarjeta de contacto, registro de miembros, lotes de cambios y los siete contenidos nuevos de sobre. |
| Tarjeta de contacto | `packages/shared-crypto/src/protocol/contact-card.ts` | URI `tkp://contact?…`, huella de identidad y prueba HMAC del código de un solo uso. |
| Registro firmado | `packages/shared-crypto/src/protocol/workspace-roster.ts` | Firma y decide si un registro recibido reemplaza al vigente. |
| Lotes por espacio | `packages/shared-crypto/src/protocol/workspace-changes.ts` | Cifra cada lote con la Clave de Espacio y lo reparte para que quepa en un sobre. |
| Estado local | `apps/mobile/src/core/sync-state.ts` | Teléfonos vinculados, registros, lápidas, foto base e invitaciones, sellado con su propia clave. |
| Interfaz | `app/sync/card.tsx`, `app/sync/join.tsx`, `app/sync/invite.tsx`, `app/workspace/[id].tsx` | QR propio, unirse, invitar y gestionar miembros. |

### 4-ter.2. Vincular un teléfono nuevo

```mermaid
sequenceDiagram
    participant A as Teléfono con la bóveda
    participant R as Relay (buzón)
    participant B as Teléfono nuevo
    A->>A: Muestra QR (id, huella, código de un solo uso)
    B->>R: Pide la identidad de A
    R-->>B: Identidad de A
    Note over B: Comprueba que su huella es la del QR
    B->>R: device_link_request (sellado, con HMAC del código)
    R-->>A: Sobre pendiente
    Note over A: Verifica el HMAC: solo quien vio el QR pudo calcularlo
    Note over A,B: Ambas pantallas muestran el mismo código de seguridad
    A->>A: El usuario aprueba con biometría
    A->>R: linked_phones + workspace_grant + workspace_items (cada espacio)
    R-->>B: Sobres pendientes
    Note over B: Reemplaza su bóveda por la recibida y guarda las claves con su propia Clave Raíz
```

### 4-ter.3. Compartir un espacio con otra persona

```mermaid
sequenceDiagram
    participant O as Dueño
    participant R as Relay (buzón)
    participant C as Persona invitada
    C->>C: Muestra su QR «Recibir un espacio»
    O->>R: workspace_invite (sin claves ni elementos, con HMAC)
    R-->>C: Invitación con el código de seguridad
    C->>R: workspace_invite_reply (acepta)
    R-->>O: Respuesta
    Note over O: Nueva versión del registro con C (editor o lector)
    O->>R: workspace_grant a todos + workspace_items a C
    R-->>C: Clave del espacio y elementos
    Note over O,C: Desde ahí, solo dueños y editores pueden enviar cambios
```

### 4-ter.4. Reglas que aplica cada teléfono

```mermaid
flowchart TD
    IN["Sobre recibido"] --> K{"¿Tipo?"}
    K -- "workspace_grant" --> G{"¿Firma un dueño del registro vigente o quien nos presentó?"}
    G -- "no" --> X["Se descarta"]
    G -- "sí, versión más nueva" --> GI["Instala registro y Clave de Espacio"]
    K -- "workspace_items" --> I{"¿El remitente es dueño o editor?"}
    I -- "no (lector o ajeno)" --> X
    I -- "sí" --> D["Descifra con la clave de esa época"]
    D --> L["Gana la última escritura por elemento; las lápidas evitan resurrecciones"]
    K -- "workspace_exit" --> E{"¿Lo envía un dueño?"}
    E -- "sí" --> RM["Quita el espacio de este teléfono"]
    E -- "no" --> X
```

- **Publicación:** tras cada cambio (2 s de espera para agrupar), el servicio compara la bóveda con la foto de lo último enviado y manda solo lo nuevo, lo cambiado y lo borrado. Lo recibido entra en la foto, así nada rebota.
- **Lector:** el store rechaza en el teléfono cualquier cambio en un espacio de solo lectura (`WORKSPACE_READ_ONLY`). Además, los demás teléfonos descartan lo que envíe un lector.

## 4-quater. Autocompletado Avanzado (Fase 5a)

### 4-quater.1. Guardar en el teléfono un acceso escrito a mano

```mermaid
sequenceDiagram
    participant P as Página
    participant CS as Content Script
    participant SW as Service Worker
    participant M as Teléfono
    P->>CS: Envío del formulario (evento real)
    CS->>CS: Lee usuario y contraseña escritos a mano
    CS->>SW: CONTENT_LOGIN_CAPTURED
    Note over SW: Origen tomado de sender.url (HTTPS o equipo local)<br/>Contraseña solo en memoria, 120 s
    SW-->>CS: captureId
    CS->>P: Aviso propio (shadow DOM cerrado)
    P->>CS: Clic real en «Guardar en el teléfono» (o desde el Popup)
    CS->>SW: CONTENT_SAVE_DECISION
    SW->>M: save_credential_offer (cifrado PQ-E2EE)
    Note over SW: Se borra la contraseña de la memoria
    M->>M: Hoja «Guardar inicio de sesión» + biometría
    M->>SW: save_credential_result (saved / updated / dismissed)
    SW->>CS: Cierra el aviso
```

Si el teléfono no está conectado, la oferta queda «en espera» en la memoria del Service Worker y se envía sola cuando el canal vuelve (`onSessionReady`).

### 4-quater.2. Código 2FA y registro asistido

```mermaid
flowchart LR
    T["Teléfono: «Enviar código al navegador» + biometría"] --> C["Calcula el código vigente"]
    C --> E["totp_inject (código + dominio)"]
    E --> S{"Service Worker: ¿dominio = pestaña?"}
    S -- "no" --> B["Bloqueado siempre (sin opción de forzar)"]
    S -- "sí" --> CS{"Content Script: ¿dominio = página?"}
    CS -- "no" --> B
    CS -- "sí" --> W["Escribe el código (campo único o cajitas)"]
    W --> A["injection_ack al teléfono"]
    B --> A
```

- **Registro asistido:** con una pestaña de registro preparada, el teléfono genera la contraseña, la guarda y la envía con `credential_inject`, que rellena contraseña y confirmación.
- **Entradas al flujo:** botón del Popup, botón dentro del campo, atajo `Alt+Shift+K` y menú contextual. Todas terminan en `detectAndPrepareTab`.

## 4-quinquies. Llaves de Acceso con el Teléfono (Fase 5b)

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Regla del `rpId` y contratos | `packages/shared-types` (`isValidWebAuthnRpId`, `PasskeyItem`, `passkey_request` / `passkey_response`) | Valida el sitio frente al origen y define los mensajes y el elemento de la bóveda. |
| Autenticador | `packages/shared-crypto/src/protocol/webauthn-authenticator.ts` + `core/cbor.ts` | Crea llaves P-256, arma `clientDataJSON`, datos del autenticador y atestación `none`, y firma ES256. |
| Interceptor | `apps/extension/src/core/passkey-interceptor.ts` → `passkey-main.js` (mundo de la página) | Envuelve `navigator.credentials` y construye el `PublicKeyCredential`. |
| Puente | `apps/extension/src/infrastructure/passkey-bridge.ts` (mundo aislado) | Pasa peticiones y respuestas entre la página y el Service Worker. |
| Controlador | `apps/extension/src/infrastructure/sw/passkey-controller.ts` | Pone el origen real, valida, envía al teléfono y espera con caducidad. |
| Decisiones del teléfono | `apps/mobile/src/core/passkey-requests.ts` | Rechazar, crear, elegir, avisar de llave existente o delegar en el navegador. |
| Interfaz | `PasskeySheet` (hoja global) y `app/passkey/[id].tsx` | Aprobar con biometría y ver, mover o borrar llaves. |

```mermaid
sequenceDiagram
    participant S as Sitio (página)
    participant I as Interceptor (mundo de la página)
    participant B as Puente (mundo aislado)
    participant SW as Service Worker
    participant M as Teléfono
    S->>I: navigator.credentials.get({ challenge, rpId })
    I->>B: tapkeypass:passkey-request (JSON)
    B->>SW: CONTENT_PASSKEY_REQUEST
    Note over SW: Origen = sender.url<br/>rpId válido para ese origen (regla de WebAuthn)
    SW->>M: passkey_request (cifrado PQ-E2EE)
    Note over M: Comprueba el rpId otra vez<br/>Hoja + biometría
    M->>M: clientDataJSON propio + firma ES256 con la llave de la bóveda
    M->>SW: passkey_response (firma, nunca la clave)
    SW->>B: Resultado
    B->>I: tapkeypass:passkey-response
    I->>S: PublicKeyCredential
    Note over I,S: Si el resultado es «fallback», el interceptor<br/>llama al método original del navegador
```

---

## 4-sexies. Sitio Público (Fase 6)

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Contenido tipado | `apps/web/src/core/` | Ids de páginas, preguntas, hitos, plataformas, residencia de datos y afirmaciones con evidencia. Desde la Fase 7a, los planes se importan de `@tapkeypass/shared-types`. |
| Textos | `apps/web/src/common/i18n/messages/{es,en}.json` | Todos los textos; el español define las claves y el inglés debe tener las mismas (lo comprueba una prueba). |
| Enrutado por idioma | `src/common/i18n/routing.ts` + `src/proxy.ts` | `/es/...` y `/en/...`; la raíz elige por `Accept-Language`; sin cookie de idioma. |
| Render estático | `src/app/[locale]/**` con `generateStaticParams` | 37 rutas generadas en el build; ninguna página necesita servidor. |
| PWA | `src/app/sw.ts` + `src/app/serwist/[path]/route.ts` | Precarga el build y las páginas «sin conexión» y las sirve cuando no hay red. |
| SEO | `src/common/seo/` + `sitemap.ts`, `robots.ts`, `manifest.ts`, `og-image.png` | Canonical, hreflang con `x-default`, Open Graph por idioma, JSON-LD y sitemap. |
| Cabeceras de seguridad | `apps/web/next.config.ts` | CSP, `frame-ancestors none`, `nosniff`, HSTS, política de permisos y COOP. |

```mermaid
flowchart TD
    V["Visitante abre /"] --> P{"proxy.ts (next-intl)"}
    P -- "Accept-Language: es" --> ES["/es (HTML estático)"]
    P -- "Accept-Language: en" --> EN["/en (HTML estático)"]
    ES --> SW["Registra /serwist/sw.js"]
    EN --> SW
    SW --> PRE["Precarga el build y /es/offline, /en/offline"]
    N["Navegación sin red a una página no visitada"] --> F{"¿Está en caché?"}
    F -- "sí" --> C["Página en caché"]
    F -- "no" --> OFF["Página «sin conexión» del idioma de la URL"]
```

**Afirmaciones verificables.** Cada afirmación de la página de Seguridad declara en `claims.ts` las rutas del repositorio que la demuestran (código y, al menos, una prueba). `claims.test.ts` falla si alguna ruta deja de existir y la página muestra esas rutas (enlazadas al repositorio si se configura `NEXT_PUBLIC_SOURCE_URL`).

---

## 4-septies. Planes y Políticas del Relay (Fase 7a)

El relay puede aplicar dos tipos de reglas: **planes** (qué funciones con coste de infraestructura ofrece) y **políticas** (qué exige una organización que instala su propio relay). Ninguna de las dos le da acceso al contenido: el relay sigue viendo solo cabeceras de sobres (tipo, remitente, destinatario y tamaño).

### 4-septies.1. Piezas

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Matriz de planes | `packages/shared-types/src/core/plans.ts` | Fuente única para el sitio, el relay y las apps. Los planes son acumulativos (lo comprueba una prueba). |
| Derechos por tipo de sobre | `packages/shared-types/src/protocol/relay-policy.ts` | `MAILBOX_KIND_FEATURE`: cada tipo de sobre exige una función o ninguna. `trust_revocation` y `workspace_exit` nunca se limitan. |
| Resolución de plan | `apps/relay-server/src/core/policy/plan-resolver.ts` | Puerto `PlanResolverPort` (Strategy). Hoy `StaticPlanResolver` con `RELAY_DEFAULT_PLAN`; en la Fase 7b, un resolvedor por organización. |
| Puerta de políticas | `apps/relay-server/src/core/policy/policy-gate.ts` | Clasifica cada ruta en una operación y decide con la red y la franja horaria. |
| Lista de redes | `apps/relay-server/src/infrastructure/policy/network-allowlist.ts` | `BlockList` de Node, con IPv4 dentro de IPv6 normalizada. |
| Aprobación y administración | `apps/relay-server/src/core/admin/` + `infrastructure/admin/admin-routes.ts` | Estado `approved` o `pending` por dispositivo; listar, aprobar y revocar. |
| Documento público | `GET /v1/policy` | Lo leen las apps para mostrar la política y endurecer sus límites. |
| Teléfono | `apps/mobile/src/core/relay-policy.ts` + `RelayPolicyCard` | Bloqueo automático = mínimo entre el de la app y el de la política. Tarjeta informativa en Sincronía. |

### 4-septies.2. Qué regla se aplica a cada operación

| Operación | Rutas | Red permitida | Franja horaria | Plan |
| :--- | :--- | :--- | :--- | :--- |
| `public` | `/health`, `/v1/policy` | No | No | No |
| `live-channel` | WebSocket `/ws` (al conectar y en cada mensaje) | Sí | Sí | No (el contenido va cifrado de extremo a extremo) |
| `register` | `POST /v1/devices` | Sí | Sí | No (el máximo de dispositivos es una política) |
| `sync` | Buzón, acuses, token push, prekey propia | Sí | Sí | Por tipo de sobre |
| `security` | Reto, token, prekey de otro, baja propia, `trust_revocation` | Sí | No | Nunca |
| `recovery` | Subir, leer y borrar la copia de recuperación | Sí | No | Solo subir (`onlineRecovery`) |
| `admin` | `/v1/admin/*` | Sí | No | No |

La franja horaria no se aplica a las operaciones de seguridad ni a la recuperación: fuera de horario siempre se puede revocar un dispositivo perdido o recuperar la bóveda.

### 4-septies.3. Alta de un dispositivo con aprobación

```mermaid
sequenceDiagram
    participant D as Dispositivo nuevo
    participant R as Relay
    participant A as Administrador
    D->>R: POST /v1/devices (registro firmado)
    R-->>D: { ok: true, approval: "pending" }
    D->>R: POST /v1/auth/challenge + /v1/auth/token (firma válida)
    R-->>D: 403 DEVICE_PENDING_APPROVAL
    A->>R: GET /v1/admin/devices?approval=pending (Bearer token)
    R-->>A: lista con plataforma, huella y fechas
    A->>R: POST /v1/admin/devices/:id/approve
    D->>R: reto + token
    R-->>D: token de 15 min
```

Mientras está pendiente, el dispositivo no recibe sobres y su prekey no se entrega a nadie (404). El relay comprueba la firma antes de responder `DEVICE_PENDING_APPROVAL`, para no revelar el estado de un dispositivo a quien no tiene su identidad.

### 4-septies.4. Límites conocidos (Fase 7a)

- El relay asigna un `accountId` aleatorio a cada dispositivo y no puede agrupar dispositivos por persona por sí solo. Desde la Fase 7b, el límite «1 navegador + 1 teléfono» del plan Gratis se aplica a cada persona **dentro de una organización** (ver 4-octies). A quien usa el relay sin organización no se le puede aplicar: no hay cuentas, y es una decisión de privacidad.
- Las funciones que viajan dentro del canal en vivo cifrado (por ejemplo, llaves de acceso) no se pueden limitar por plan en el relay, porque el relay no ve el contenido. Es una consecuencia buscada del diseño.
- La consola web de administración con SSO es la Fase 7c; hoy la API se usa con `curl` o cualquier cliente HTTP.

---

## 4-octies. Organizaciones, Miembros y Auditoría (Fase 7b)

Una organización agrupa a personas, y cada persona agrupa sus dispositivos. El relay aprende **solo** eso: qué dispositivos son de qué persona y con qué rol. Contraseñas, espacios y contenido siguen cifrados de extremo a extremo.

### 4-octies.1. Piezas

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Contratos | `packages/shared-types/src/protocol/organization.ts` | Roles, límites por plan, peticiones, vistas y texto canónico del hash de auditoría. |
| Firmas | `packages/shared-crypto/src/protocol/organization-auth.ts` | Unirse (`org-enroll`), atestar (`org-attestation`) y sumarse (`org-attach`), cada una en su dominio. |
| Cliente | `packages/shared-crypto/src/protocol/organization-client.ts` | Lo usan el teléfono y la extensión; registra el dispositivo antes de unirse o sumarse. |
| Casos de uso | `apps/relay-server/src/core/organization/organization-service.ts` | Unirse, sumarse, invitar, roles, quitar, salir, auditoría. Implementa además `PlanResolverPort` (plan y rol por dispositivo). |
| Cadena de auditoría | `apps/relay-server/src/core/organization/audit-chain.ts` | Construye y verifica la cadena de hashes. |
| Repositorios | `apps/relay-server/src/infrastructure/organization/` | PostgreSQL (Prisma) y memoria, con la misma batería de pruebas. |
| Rutas | `/v1/org/...` (dispositivos) y `/v1/admin/orgs/...` (operador) | Mismos casos de uso con dos tipos de actor. |
| Teléfono | `OrganizationCard` (Sincronía) y `app/organization/index.tsx` | Unirse, sumar dispositivos, salir; invitar y gestionar miembros si administra. |
| Extensión | `pairing-controller.ts` (`org_attestation`) | Acepta la atestación solo de su teléfono de confianza y solo si la nombra a ella. |

### 4-octies.2. Unirse y sumar dispositivos

```mermaid
sequenceDiagram
    participant O as Operador o administrador
    participant R as Relay
    participant P as Teléfono de Ana
    participant B as Navegador de Ana
    O->>R: crear invitación (rol)
    R-->>O: código de un solo uso (se guarda su SHA-256)
    O-->>P: comparte el código por un canal de confianza
    P->>R: POST /v1/org/enroll {código, nombre} firmado (org-enroll)
    R-->>P: miembro creado; el teléfono queda aprobado
    P->>B: org_attestation por el canal en vivo cifrado (firmada con org-attestation)
    B->>R: POST /v1/org/attach {atestación} firmado por el navegador (org-attach)
    R-->>B: navegador sumado (y aprobado), si cabe en el límite del plan
```

- La atestación viaja por el **canal en vivo** hacia los navegadores porque un dispositivo pendiente de aprobación no puede leer el buzón. Hacia los teléfonos vinculados viaja como sobre sellado `org_attachment`.
- El relay exige las **dos** firmas: la del teléfono del miembro (es su dispositivo) y la del propio dispositivo (consiente). Así nadie puede apropiarse del navegador de otra persona.

### 4-octies.3. Roles

| Acción | Dueño | Administrador | Miembro | Lector |
| :--- | :---: | :---: | :---: | :---: |
| Invitar | Cualquier rol | Miembro o lector | — | — |
| Ver miembros y auditoría | Sí | Sí | — | — |
| Cambiar roles y quitar | Cualquiera menos a sí mismo | Miembros y lectores | — | — |
| Renombrar la organización | Sí | — | — | — |
| Usar el plan de la organización | Sí | Sí | Sí | Sí |
| Invitar a espacios compartidos o entregar su clave | Sí | Sí | Sí | **No** (el relay lo rechaza) |

Nadie puede dejar la organización sin dueño, ni siquiera el operador: primero hay que nombrar a otro. El plan y el máximo de dispositivos por persona los fija el operador del relay.

### 4-octies.4. Auditoría

Cada evento guarda `seq`, quién (operador o miembro), qué, sobre qué miembro o dispositivo, un dato breve (por ejemplo, el rol), el hash del anterior y su propio hash SHA-256. `GET /v1/org/audit/verify` recorre la cadena y devuelve el primer número de secuencia roto. Eventos: `org_created`, `org_updated`, `invite_created`, `invite_revoked`, `member_enrolled`, `device_attached`, `role_changed`, `member_removed`, `member_left`, `device_approved` y `device_revoked`.

### 4-octies.5. Límites conocidos (Fase 7b)

- La cadena **detecta** la manipulación, pero no la impide: alguien con acceso a la base de datos podría reescribirla entera. Desde la Fase 7c, los puntos de control guardados fuera del relay delatan también esa reescritura (sección 4-nonies.4).
- Quitar a una persona da de baja sus dispositivos en el relay, pero no borra lo que ya tiene en su teléfono. Si compartía espacios, hay que sacarla también de ellos para que sus claves cambien.
- Los eventos de uso firmados por el teléfono (por ejemplo, «se envió una cuenta del espacio X») no existen: se decidió auditar solo en el servidor.

## 4-nonies. Consola de Administración con SSO y Anclaje de la Auditoría (Fase 7c)

La consola (`apps/console`) es una aplicación Next.js 16 **con servidor**, separada del sitio público: el sitio es estático, no usa cookies y guarda páginas sin conexión; la consola tiene sesión, renderiza cada petición y no se guarda en ningún caché. Sigue el patrón «backend para el frontend»: el navegador solo habla con el servidor de la consola, y este con el relay.

### 4-nonies.1. Piezas

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Contratos | `packages/shared-types/src/protocol/console.ts` | Roles de consola, concesiones SSO, configuración por organización, sesión y reglas de URL del emisor. |
| Cadena compartida | `packages/shared-crypto/src/protocol/audit-chain.ts` | Verificación completa con puntos de control y verificación incremental de testigo. La usan relay, consola y teléfono. |
| Casos de uso | `apps/relay-server/src/core/console/console-service.ts` | Enlace SSO (operador), canje de ID token, sesión, cierre y actor de consola por organización. |
| Verificador OIDC | `apps/relay-server/src/infrastructure/console/jose-id-token-verifier.ts` | Descubrimiento acotado al emisor configurado y verificación con `jose`. |
| Repositorios | `apps/relay-server/src/infrastructure/console/` | PostgreSQL (Prisma) y memoria, con la misma batería de pruebas. |
| Rutas | `/v1/console/...` (consola) y `/v1/admin/orgs/:orgId/sso` (operador) | Mismos casos de uso de organizaciones con un tercer tipo de actor: `console`. |
| Consola | `apps/console` | OIDC con PKCE (`oauth4webapi`), cookies, acciones de servidor con Zod, MUI con tema de la marca, CSP con nonce. |
| Testigo | `apps/mobile/src/core/audit-witness.ts` | El teléfono de dueños y administradores guarda el último eslabón visto y comprueba lo nuevo. |

### 4-nonies.2. Entrar a la consola

```mermaid
sequenceDiagram
    participant N as Navegador
    participant C as Servidor de la consola
    participant I as Proveedor de identidad (OIDC)
    participant R as Relay
    N->>C: GET /api/auth/login
    C->>I: descubrimiento (.well-known)
    C-->>N: 302 al proveedor (state, nonce, reto PKCE) + cookie HttpOnly de transacción
    N->>I: inicia sesión con su cuenta de empresa
    I-->>N: 302 a /api/auth/callback?code&state
    N->>C: GET /api/auth/callback
    C->>I: canje del código con el verificador PKCE
    I-->>C: ID token (firmado)
    C->>R: POST /v1/console/session {idToken}
    R->>I: claves públicas (JWKS) del emisor configurado
    R-->>C: sesión propia (token opaco, 1 h) + organizaciones y roles
    C-->>N: cookie HttpOnly con el token de sesión
```

- El relay **vuelve a verificar** el ID token (firma, emisor, audiencia, caducidad y menos de 5 minutos de antigüedad) y guarda su SHA-256: el mismo ID token no se canjea dos veces, ni siquiera después de cerrar sesión.
- El relay solo consulta emisores que el operador configuró: un ID token de otro emisor se rechaza sin contactar a nadie.
- Un correo solo cuenta si el proveedor lo marca como verificado. Los grupos se leen de la claim que elija cada organización (`groups` por defecto).

### 4-nonies.3. Roles de consola

| Acción | `admin` | `auditor` |
| :--- | :---: | :---: |
| Ver miembros, invitaciones y auditoría | Sí | Sí |
| Crear y anular invitaciones | Miembro o lector | — |
| Cambiar roles y quitar | Miembros y lectores | — |
| Gestionar dueños o administradores, renombrar | — | — |

El acceso se **recalcula en cada petición** con la configuración vigente. En la auditoría queda la referencia seudónima de la persona (128 bits de SHA-256 de emisor y sujeto), nunca su correo.

### 4-nonies.4. Anclaje externo de la auditoría

1. **Verificación independiente (consola).** En cada carga de «Auditoría», el servidor de la consola descarga la cadena completa y la recalcula con el algoritmo compartido. No usa el `/verify` del relay.
2. **Puntos de control (consola).** Con la cadena íntegra, «Descargar punto de control» entrega un JSON con el último eslabón (`seq` y `hash`). Más adelante, «Comprobar punto de control» verifica que la cadena actual sigue pasando por él. Si el relay reescribió la historia anterior (aunque recalculara todos los hashes) o borró los últimos eventos, no coincide.
3. **Testigo (teléfono).** El teléfono de dueños y administradores guarda en el almacén seguro el último eslabón que comprobó. En cada comprobación pide solo lo nuevo desde ese eslabón (incluido) y verifica que sigue igual y que lo nuevo se enlaza. Si no, conserva el punto de control antiguo como prueba y muestra una alerta.

### 4-nonies.5. Límites conocidos (Fase 7c)

- Un relay malicioso podría mostrar historias distintas a clientes distintos. Los puntos de control lo descubren en cuanto alguien compara el suyo con la cadena que recibe, pero no hay todavía un registro público que compare testigos entre sí.
- La consola no gestiona organizaciones ni planes: eso sigue siendo del operador (API de administración).
- Un administrador de consola no puede nombrar dueños ni administradores: esas decisiones se toman desde el teléfono de un dueño.
- La consola no es una PWA, a propósito (ADR-025).

---

## 4-decies. Licencia, Precios Configurables y Publicación Verificable (Fase 8)

La Fase 8 no cambia el protocolo: prepara el producto para salir al público. Suma tres piezas: la licencia AGPL visible en cada aplicación, los precios fuera del código y una cadena de publicación que cualquiera puede comprobar (ADR-026).

### 4-decies.1. Piezas

| Pieza | Ubicación | Qué hace |
| :--- | :--- | :--- |
| Datos del proyecto | `packages/shared-types/src/common/project.ts` | `PROJECT`: licencia SPDX, URL del código, correo de seguridad y plazo de respuesta. Una sola fuente para las cinco aplicaciones. |
| Esquema de precios | `packages/shared-types/src/core/pricing.ts` | `PricingConfigSchema`: moneda, proveedor, modo de cada plan, precios y enlaces de pago con lista de dominios por proveedor. |
| Configuración de precios | `apps/web/config/pricing.json` | Lo que edita quien opera el sitio. Se valida al compilar; un error detiene el build. |
| Oferta por plan | `apps/web/src/core/pricing.ts` | `planOffer`: traduce la configuración a lo que muestra cada tarjeta (gratis, por anunciar, contactar o precios con botón de pago). |
| `security.txt` | `apps/web/src/app/.well-known/security.txt/route.ts` | Contacto de seguridad según RFC 9116, generado en el build con caducidad de 180 días. |
| Aviso de licencia | Pie del sitio, de la consola, del popup de la extensión y de la pantalla Sincronía | Licencia y enlace al código fuente; el relay lo informa en `/health`. |
| SBOM | `tools/release/sbom.mjs` + `licenses.mjs` | `pnpm sbom` (integrado, CycloneDX) por aplicación y control de licencias compatibles con la AGPL. |
| ZIP reproducible | `tools/release/stored-zip.mjs` + `pack-extension.mjs` | ZIP sin compresión con entradas ordenadas y fecha fija, más `SHA256SUMS`. |

### 4-decies.2. Del archivo de precios a la página

```mermaid
flowchart LR
    J[apps/web/config/pricing.json] -->|build| Z{PricingConfigSchema}
    Z -->|inválido| X[El build se detiene]
    Z -->|válido| O[planOffer por plan]
    O --> F[Gratis]
    O --> A[Por anunciar]
    O --> C[Contactar: correo o /business]
    O --> P[Precios + botón de pago]
    P -->|enlace https del proveedor| K[Pago alojado: Stripe, Mercado Pago, Paddle o Lemon Squeezy]
    K -.->|sin webhooks| R[El operador asigna el plan: organización o relay dedicado]
```

El sitio sigue siendo estático y sin cookies: el pago ocurre en la página del proveedor, y TapKeyPass no recibe datos de tarjetas.

### 4-decies.3. Publicación verificable

```mermaid
flowchart TD
    B1[pnpm build + build:firefox] --> R1[pnpm release:extension]
    R1 --> S1[SHA256SUMS]
    S1 --> B2[Recompilar desde cero]
    B2 --> R2[pnpm release:extension --check]
    R2 -->|mismos SHA-256| OK[Paquetes + SHA256SUMS + SBOM como artefactos del CI]
    R2 -->|distintos| FAIL[El CI falla]
```

Cualquier persona puede repetir el proceso desde la etiqueta de la versión y comparar el SHA-256 con el publicado (manual de usuario, «Verificar una versión»).

### 4-decies.4. Límites conocidos (Fase 8)

- Sin webhooks de pago: asignar el plan después de cobrar es manual.
- El plan se asigna por organización (`PUT /v1/admin/orgs/:orgId`) o por relay (`RELAY_DEFAULT_PLAN`). El Plus individual llegó en la sección 4-undecies.
- La reproducibilidad está comprobada con la misma versión de Node y de las dependencias del lockfile; el CI es la referencia.
- Las tiendas vuelven a firmar el paquete: lo verificable es el ZIP enviado.
- Aún sin auditoría externa; el alcance sugerido está en [THREAT_MODEL.md](THREAT_MODEL.md).

---

## 4-undecies. Salida a Tiendas: Perfil de Tienda, Borrado de Datos, Plus Individual y Firma en el CI

Lo que faltaba para enviar la versión 1.0.0 a las tiendas. Todo el proyecto sigue en la versión **1.0.0** hasta la salida a producción.

### 4-undecies.1. Perfil de compilación de la extensión

```mermaid
flowchart LR
    ENV{¿TKP_RELAY_URL?} -->|no| DEV[Desarrollo: relay ws://127.0.0.1:8787/ws + permisos a localhost para el sandbox y la e2e]
    ENV -->|sí| CHECK{releaseRelayUrlProblem}
    CHECK -->|wss:// y dominio público| REL[Tienda: esa URL por defecto y manifiesto SIN host_permissions]
    CHECK -->|local, sin TLS o inválida| STOP[La compilación se detiene]
```

| Pieza | Responsabilidad |
| :--- | :--- |
| `packages/shared-types/src/common/relay-url.ts` | `releaseRelayUrlProblem`: única regla de «relay de tienda» (`wss://`, sin credenciales, sin `localhost`, `*.local`, loopback ni redes privadas). |
| `apps/extension/build-profile.ts` | Lee `TKP_RELAY_URL`, entrega las constantes de compilación (`define`) y ajusta el manifiesto al perfil. |
| `apps/extension/src/common/build-flags.ts` | Único punto del código que lee esas constantes (`DEFAULT_RELAY_URL`, `LOCAL_SANDBOX_ENABLED`). |
| `apps/mobile/app.config.ts` | Misma regla para `EXPO_PUBLIC_RELAY_URL` en el perfil `production` (copia vigilada por una prueba de paridad, porque el cargador de Expo no puede importar el paquete ESM). |
| `turbo.json` | Declara `TKP_RELAY_URL` en el `build`: Turborepo filtra las variables que no se declaran. |

Sin permisos de sitio fijos, la extensión sigue hablando con el relay: el WebSocket no los necesita y las llamadas HTTPS usan CORS (`RELAY_ALLOWED_ORIGINS` incluye `chrome-extension://*` y `moz-extension://*`).

### 4-undecies.2. Borrar los datos del teléfono en el relay

```mermaid
sequenceDiagram
    participant P as Persona
    participant T as Teléfono
    participant R as Relay
    participant N as Navegadores y teléfonos vinculados
    P->>T: «Borrar mis datos del relay» + biometría
    T->>R: borrar respaldo en línea (si existe)
    T->>N: aviso sellado de revocación y desvinculación
    loop cada relay que usa el teléfono
        T->>R: DELETE /v1/devices/me
        R->>R: forgetDevice: sale de su organización (auditoría: member_left o device_revoked)
        R->>R: borra sobres y tokens, después el dispositivo y su cuenta anónima
    end
    T->>T: olvida organización, testigo de auditoría y token push (solo si todo se borró)
```

- **Núcleo del teléfono:** `apps/mobile/src/core/relay-erasure.ts` fija el orden y el criterio de éxito; el almacén solo conecta los adaptadores.
- **Relay:** `MailboxService.eraseSelf` usa el puerto `DeviceMembershipPort` (lo implementa `OrganizationService.forgetDevice`), así el buzón no conoce las organizaciones.
- **Página web:** `/legal/deletion` (es/en), enlazada desde el pie, para el campo de Google Play.

### 4-undecies.3. Plus individual y caducidad del plan

- **Plus = organización de una persona.** `PLAN_MEMBER_LIMITS` limita Plus a 1 persona: no se crean más invitaciones ni se une nadie más, y no se puede bajar a Plus una organización con varias personas. Se reutiliza el mecanismo auditado de las organizaciones (código de un solo uso y atestaciones de doble firma) para agrupar el teléfono y los navegadores de esa persona.
- **Caducidad:** `Organization.planExpiresAt` (migración aditiva `20261219000000_plan_expiry`). Plan efectivo = el contratado mientras no caduque; después, `RELAY_DEFAULT_PLAN`. Se aplica al buzón, a los límites de dispositivos y a las invitaciones.
- **Respaldo en línea con el plan del teléfono:** `PUT /v1/recovery` acepta, opcionalmente, el token del teléfono; con él, el relay aplica el plan de ese teléfono. Solo lo presenta un teléfono que pertenece a una organización.

### 4-undecies.4. Versión de tienda firmada por el CI

```mermaid
flowchart TD
    TAG[git push de la etiqueta v1.0.0] --> V[pnpm release:version --tag]
    V --> B[pnpm build con TKP_RELAY_URL]
    B --> T[Pruebas + web-ext lint + SBOM]
    T --> P1[release:extension --release]
    P1 --> RB[Recompilar desde cero]
    RB --> P2[release:extension --release --check]
    P2 --> A[attest-build-provenance: ZIP, SHA256SUMS y SBOM]
    A --> GH[Versión de GitHub con los archivos]
```

La firma es una atestación de procedencia de Sigstore emitida con la identidad OIDC del flujo: no hay claves privadas que custodiar, y cualquiera la comprueba con `gh attestation verify <archivo> --repo HeriEspinosa/TapKeyPass`.

### 4-undecies.5. Límites conocidos

- Un teléfono que solo está **pendiente de aprobación** no obtiene token y no puede borrarse solo: lo borra el operador (`/v1/admin/devices/:id/revoke`).
- La auditoría de una organización conserva que el dispositivo salió (identificadores aleatorios, sin contenido); borrarla rompería su cadena.
- Si quien borra era la única dueña de una organización de equipo, la organización queda sin dueño hasta que el operador nombre otro.
- La renovación de Plus es manual (sin webhooks): el operador mueve `planExpiresAt`.
- Las atestaciones gratuitas de GitHub exigen que el repositorio sea público.

---

## 5. Flujo Completo de Operación en Tiempo Real

```mermaid
sequenceDiagram
    actor User as Usuario
    participant ExtUI as Extension Popup
    participant ExtSW as Service Worker MV3
    participant ExtCS as Content Script (DOM)
    participant Relay as Relay Server (WS)
    participant Mob as App Móvil (Expo)

    User->>ExtUI: Pulsa "Detectar y resaltar campos"
    ExtUI->>ExtSW: DETECT_AND_PREPARE_TAB
    ExtSW->>ExtCS: chrome.scripting.executeScript + HIGHLIGHT_FIELDS
    ExtCS-->>ExtSW: origin, hostname, title, fields (email/password/shadowDOM)
    ExtSW->>Relay: EncryptedFrame(ready_for_credential)
    Relay-->>Mob: Reenvía EncryptedFrame (< 2 ms)
    Mob->>Mob: Descifra y prioriza la cuenta coincidente en FlashList
    User->>Mob: Toca la cuenta y confirma biometría (FaceID / Huella)
    Mob->>Relay: EncryptedFrame(credential_inject)
    Relay-->>ExtSW: Reenvía EncryptedFrame (< 2 ms)
    ExtSW->>ExtSW: Verifica AEAD + Anti-Replay (<=30s) + Dominio Anti-Phishing
    ExtSW->>ExtCS: INJECT_CREDENTIAL
    ExtCS->>ExtCS: Verifica dominio + limpia inputs + setter nativo + eventos SPA
    ExtCS-->>ExtSW: injection_ack (injected) + limpia referencias RAM
    ExtSW->>Relay: EncryptedFrame(injection_ack)
    Relay-->>Mob: Confirma inyección exitosa (feedback háptico)
```

---

## 6. Ciclo de Vida del Service Worker en Manifest V3

```mermaid
stateDiagram-v2
    [*] --> Idle: Extensión instalada
    Idle --> Pairing: Usuario pulsa "Vincular (QR)"
    Pairing --> PairedActive: Handshake PQ-E2EE confirmado
    PairedActive --> Hibernated: Navegador suspende SW tras inactividad
    Hibernated --> Rehydrating: Evento Popup o alarma/mensaje entrante
    Rehydrating --> PairedActive: Restaura claves desde chrome.storage.session y reconecta WS (backoff)
    PairedActive --> Idle: Usuario desvincula o cierra navegador (RAM purgada)
```

---

**Firmado por Ing. Heri Espinosa.**
