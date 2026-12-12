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

### 2.4. `apps/extension` (Cliente de Navegador Manifest V3)
- **`src/core/`**: `dom-detector.ts` (búsqueda recursiva en DOM y Shadow DOM abierto), `dom-injector.ts` (overlay visual en Shadow DOM aislado, limpieza previa del input, setter nativo de `HTMLInputElement.prototype.value`, `_valueTracker` de React y verificación anti-phishing) e `internal-messages.ts`.
- **`src/infrastructure/`**:
  - `service-worker.ts`: **Raíz de composición**. Solo ensambla los componentes del directorio `sw/` y enruta los comandos del Popup validados con Zod.
  - `sw/state-repository.ts` (**Repository**): estado público del Popup, persistencia en `chrome.storage.session` (memoria volátil, nunca disco) validada con Zod al leerse, y URL del relay en `chrome.storage.local`.
  - `sw/relay-connection.ts`: WebSocket con heartbeat, reconexión con backoff exponencial + jitter e ignorado de eventos de sockets antiguos.
  - `sw/pairing-controller.ts`: QR post-cuántico, handshake mutuo, canal cifrado e hidratación tras la hibernación (una vez por ciclo de vida del Service Worker).
  - `sw/injection-controller.ts`: detección de campos, verificación anti-phishing en primera línea, retención máxima de 60 s de credenciales bloqueadas e `injection_ack`.
  - `sw/tab-gateway.ts` (**puerto `TabGateway`**): adaptador de `chrome.tabs` / `chrome.scripting`.
  - El Service Worker no construye textos: publica eventos tipados (`ExtensionEvent`) que el Popup traduce con i18n (es/en).
  - `content-script.ts`: Script IIFE autónomo inyectado bajo demanda mediante `chrome.scripting.executeScript` (sin solicitar `<all_urls>`).
- **`src/components/`**: UI del Popup siguiendo **Atomic Design** (`atoms/`, `molecules/`, `organisms/`), Tailwind CSS v4 basado en CSS variables (cero estilos inline) y accesibilidad **WCAG AA**.

### 2.5. `apps/mobile` (Cliente Móvil React Native Expo)
- **`src/core/`**: `ports.ts` (`KeyringPort`, `EncryptedStoragePort`, `BiometricAuthPort`), `notices.ts` (avisos tipados `AppNotice` independientes del idioma; la interfaz los traduce con el hook `useNoticeText`), `vault-service.ts` (desbloqueo, CRUD cifrado, ranking inteligente por dominio del navegador, exportación/importación `.tkpv`) y `password-generator.ts` (CSPRNG sin sesgo de módulo).
- **`src/infrastructure/`**: Adaptadores nativos sobre `expo-crypto`, `expo-secure-store`, `expo-file-system`, `expo-local-authentication`, `expo-sharing`, `expo-document-picker` y `MobileRelaySyncClient`.
- **`app/`**: Rutas file-based con Expo Router (`(tabs)/index`, `(tabs)/scanner`, `(tabs)/sync`, `credential/new`, `credential/[id]`).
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
    TS --> MOB["Móvil: useAppTheme / useThemedStyles"]
    TS --> PAGE["Content script: resaltados en la página"]
```

- **`src/core/`**: lector DTCG con resolución de alias y detección de ciclos (`dtcg.ts`), esquema Zod estricto del tema (`theme-schema.ts`), catálogo cerrado de nombres (`token-names.ts`), auditoría de contraste (`contrast.ts`) y emisores CSS/TypeScript (`emitters.ts`).
- **`src/infrastructure/token-source.ts`**: único punto que toca el disco; el núcleo recibe objetos ya parseados.
- **`src/cli/`**: `generate` (DTCG → `theme.ts`) y `emit-css` (tema compilado → `tokens.css`).
- **Variables CSS:** modo claro en `:root`, oscuro con `prefers-color-scheme: dark` o forzado con `data-theme="dark"`; las duraciones pasan a 0 ms con `prefers-reduced-motion`.
- **Assets:** los SVG de `design-app/logo/` son la fuente del logo; `pnpm brand:assets` (Playwright headless) genera los PNG de la extensión (16/32/48/128) y del móvil (icono 1024, adaptativo y splash).

---

## 3. Flujo Completo de Operación en Tiempo Real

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

## 4. Ciclo de Vida del Service Worker en Manifest V3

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
