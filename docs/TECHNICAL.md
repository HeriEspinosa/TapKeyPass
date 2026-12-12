# Especificación Técnica, Criptografía y Escalabilidad — TapKeyPass

**Autor:** Ing. Heri Espinosa  
**Fecha:** 8 de diciembre de 2026

---

## 1. Protocolo Criptográfico Post-Cuántico Híbrido (PQ-E2EE)

### 1.1. Justificación del Diseño Híbrido (ADR-001)
Un adversario capaz de capturar tráfico cifrado hoy y descifrarlo en el futuro con una computadora cuántica (*Harvest Now, Decrypt Later*) comprometería un intercambio basado únicamente en curvas elípticas (`X25519`). Por otra parte, desplegar un algoritmo post-cuántico aislado sin respaldo clásico introduce riesgo de implementación nueva.

**Decisión:** Combinar **ML-KEM-768** (estándar NIST FIPS 203, seguridad equivalente a AES-192 frente a algoritmos cuánticos) con **X25519** (ECDH clásico auditado) dentro de **HKDF-SHA256**:

$$IKM = \text{"TAPKEYPASS-HYBRID-V1"} \parallel SS_{\text{ML-KEM-768}} \parallel SS_{\text{X25519}}$$

$$Salt = \text{SHA-256}(\text{sessionId} \parallel \text{pairingNonce} \parallel \text{pqPubHash})$$

A partir de $(IKM, Salt)$ se derivan 5 subclaves independientes de 256 bits con separación estricta de contexto (`info`):
1. `tapkeypass:v1:ext-to-mobile` — Cifrado AEAD en dirección Extensión → Móvil.
2. `tapkeypass:v1:mobile-to-ext` — Cifrado AEAD en dirección Móvil → Extensión.
3. `tapkeypass:v1:key-confirm-mobile` — Etiqueta HMAC de confirmación del móvil.
4. `tapkeypass:v1:key-confirm-ext` — Etiqueta HMAC de confirmación de la extensión.
5. `tapkeypass:v1:vault-sync` — Clave dedicada para instantáneas cifradas de bóveda.

### 1.1-bis. Agilidad Criptográfica y Suite por Defecto ML-KEM-1024 (ADR-003)
**Contexto:** ML-KEM-768 (categoría 3) es suficiente para la mayoría de los casos, pero clientes con requisitos regulatorios o de largo plazo exigen la categoría 5. Además, cambiar de algoritmo en el futuro no debe exigir reescribir el protocolo.

**Decisión (protocolo v2):**
- Registro `KEM_SUITES` con patrón Strategy: `TKP-KEM1024-X25519` (ML-KEM-1024 + X25519, **por defecto**) y `TKP-KEM768-X25519` (compatibilidad).
- La suite viaja en el QR (`a=<suite>`), en `handshake_pq_offer.suite` y en `handshake_pq_answer.suite`. El móvil rechaza una oferta cuya suite difiera de la del QR (anti-downgrade) y la extensión rechaza una respuesta con suite distinta a la propia.
- Los esquemas Zod validan la **longitud exacta** de la clave pública y del texto cifrado según la suite declarada.
- La suite queda ligada criptográficamente: `IKM = "TAPKEYPASS-HYBRID-V2|<suite>|" ‖ SS_ML-KEM ‖ SS_X25519` y el transcript inicia con `"TAPKEYPASS-TRANSCRIPT-V2|<suite>|"`. Las etiquetas HKDF pasan a `tapkeypass:v2:*`.

| Suite | Clave pública ML-KEM | Texto cifrado ML-KEM | Categoría NIST |
| :--- | :--- | :--- | :--- |
| `TKP-KEM1024-X25519` | 1.568 B | 1.568 B | 5 |
| `TKP-KEM768-X25519` | 1.184 B | 1.088 B | 3 |

**Consecuencia:** el QR sigue siendo compacto (solo crece el parámetro `a`) porque la clave pública completa viaja en la oferta y el QR solo fija su hash SHA-256.

### 1.1-ter. La Bóveda Nunca Viaja a la Extensión (ADR-004)
**Decisión:** se eliminó el mensaje `vault_sync_snapshot`/`vault_sync_ack` del canal móvil ↔ extensión. El navegador solo recibe la credencial puntual (`credential_inject`) autorizada con biometría. La replicación entre dispositivos con bóveda se hará con sobres sellados del buzón cifrado (Fase 4 del plan).

### 1.2. Compromiso Post-Cuántico en Código QR Compacto (ADR-002)
Una clave pública `ML-KEM-1024` ocupa 1.568 bytes (~2.091 caracteres en Base64; `ML-KEM-768`: 1.184 bytes), lo cual generaría un código QR excesivamente denso y lento de enfocar en pantallas pequeñas.

**Decisión:**
- La extensión genera su par efímero `ML-KEM` (suite por defecto 1024) y `X25519`, calcula `pqHash = SHA-256(mlKemPublicKey)` (32 bytes) y codifica únicamente `tkp://pair?v=2&sid=...&r=...&x=...&p=<pqHash>&n=<nonce>&e=<exp>&a=<suite>` (~250 caracteres, lectura < 50 ms).
- Al conectarse al relay, la extensión envía `handshake_pq_offer` con la suite y la clave pública `ML-KEM` completa.
- El móvil valida en tiempo constante que `SHA-256(offer.mlKemPublicKey) === qr.pqHash`. Si un servidor relay comprometido intentara sustituir la clave pública PQ para realizar un ataque Man-in-the-Middle, la comprobación falla inmediatamente con `CryptoError('PQ_KEY_PIN_MISMATCH')`.

### 1.3. Cifrado Autenticado AEAD y Datos Asociados (AAD)
Cada mensaje de aplicación se serializa en UTF-8 y se cifra con **`XChaCha20-Poly1305`** (nonce aleatorio CSPRNG de 192 bits, eliminando colisiones accidentales de nonce) o **`AES-256-GCM`** (nonce de 96 bits). Los metadatos de transporte viajan autenticados como AAD:

```text
AAD = "tkp:frame:v1|<sessionId>|<msgId>|<timestamp>|<direction>|<algorithm>"
```

Alterar siquiera el `timestamp`, el `sessionId` o el sentido `direction` invalida automáticamente la etiqueta Poly1305/GCM antes de procesar o consumir el identificador en el guardia anti-replay.

### 1.4. Derivación de Clave Maestra y Respaldos `.tkpv`
Los respaldos portables `.tkpv` utilizan **Argon2id** (`memoryKiB: 32768`, `iterations: 3`, `parallelism: 1`, salt aleatorio de 256 bits) para derivar la clave simétrica de 256 bits, autenticando los propios parámetros KDF y el salt dentro del AAD de `XChaCha20-Poly1305`.

---

### 1.5. Identidad de Dispositivo y Reconexión sin QR (ADR-006)

**Contexto.** Antes había que reescanear el QR cada vez que se reiniciaba el navegador, porque las claves de sesión viven en `chrome.storage.session`. Guardar claves de sesión en disco habría eliminado el secreto hacia adelante.

**Decisión.**
1. **Identidad de largo plazo por dispositivo:** firma híbrida `TKP-SIG-MLDSA87-ED25519`. ML-DSA-87 (FIPS 204, categoría 5) + Ed25519; una firma es válida solo si **ambas** verifican. Ambas claves se derivan con HKDF de **una semilla de 32 bytes**, que es lo único que se custodia.
2. **Ceremonia de confianza:** tras el QR, el teléfono anuncia su identidad y propone un `channelId`; la extensión responde con la suya. Ambos calculan `computeSafetyCode` (SHA-256 sobre las dos identidades ordenadas → 6 grupos de 5 dígitos, ≈ 99 bits) y el usuario decide **en el teléfono**. Si rechaza, la sesión se corta (posible intermediario).
3. **Reconexión:** canal estable `channelId`; cada sesión usa un par ML-KEM + X25519 **nuevo**. La oferta y la respuesta llevan `auth` (firma híbrida sobre una carga con prefijos de longitud). La respuesta firma el hash de la oferta, así queda atada a ella. La suite queda fijada al confiar (anti-downgrade) y la oferta caduca a los 2 minutos.
4. **Una sola oferta en vuelo:** la extensión solo publica la oferta firmada cuando el teléfono está presente en el canal; una respuesta con firma inválida se ignora sin destruir el par efímero (no se usó para decapsular).
5. **Custodia:**
   - Extensión: semilla cifrada con AES-256-GCM por una `CryptoKey` no extraíble en IndexedDB. Si esa clave se pierde, se crea otra identidad y se borra el vínculo.
   - Móvil: semilla en Keychain/Keystore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). La lista de navegadores de confianza se guarda sellada (`sealDocument`) con una clave aparte en Keychain/Keystore, así nadie con acceso al archivo puede añadir un navegador.

**Tamaños.** Clave pública ML-DSA-87: 2 592 B; firma: 4 627 B. Una oferta firmada ocupa unos 9 KB, por debajo del límite de 64 KB por trama del relay.

**Límites conocidos.**
- El teléfono mantiene un canal activo a la vez (el último navegador usado, o el que el usuario elija en «Conectar ahora»).
- Si el navegador revoca estando el teléfono desconectado, el teléfono no se entera hasta que el usuario lo revoca también. El buzón cifrado de la Fase 4 resolverá ambos casos.

### 1.6. Política de Autenticación Local y Privacidad en Pantalla (ADR-007)

- **Corrección de seguridad:** la versión anterior trataba como autenticado a un teléfono sin hardware biométrico. Ahora `evaluateLocalAuthentication` devuelve `biometric`, `device_credential` (PIN o patrón del sistema) o `unsecured`; en `unsecured` la bóveda no se abre (`DEVICE_NOT_SECURED`).
- **Revelar o copiar una contraseña** exige biometría o el PIN del sistema; la contraseña visible se vuelve a ocultar a los 30 s y nunca es seleccionable.
- **Portapapeles seguro:** `SecureClipboard` borra a los 30 s (`SECURITY_LIMITS.CLIPBOARD_CLEAR_MS`) **solo si** el portapapeles aún contiene el secreto.
- **Capturas:** `usePreventScreenCapture` en toda la app (FLAG_SECURE en Android) y `enableAppSwitcherProtectionAsync` en iOS.

### 1.7. Bóveda v2: Clave Raíz, Claves de Espacio y Manifiesto Autenticado (ADR-008)

**Contexto.** La bóveda v1 era un único bloque cifrado con la clave maestra. Para organizar secretos por cliente, y más adelante compartir un espacio o rotar su clave sin recifrar todo, hace falta una jerarquía.

**Decisión.**
1. **Clave Raíz:** la clave maestra de 32 bytes que ya custodia Keychain/Keystore. No cambia de lugar ni de protección.
2. **Clave de Espacio:** 32 bytes aleatorios por espacio, guardados envueltos con la Raíz (`XChaCha20-Poly1305`, AAD `tapkeypass:vault-v2:ws-key|vaultId|workspaceId`). Los metadatos del espacio (nombre, color, icono, tipo) se cifran con su propia clave.
3. **Elementos:** cada uno se cifra por separado con la clave de su espacio y el AAD `tapkeypass:vault-v2:item|vaultId|itemId|workspaceId|revision`. Mover un elemento cifrado a otro espacio, o reutilizarlo en otra revisión, rompe la autenticación.
4. **Manifiesto autenticado:** `HMAC-SHA256` con una subclave `HKDF(Raíz, salt = vaultId, info = tapkeypass:vault-v2:manifest)` sobre la lista canónica de todas las piezas cifradas. Detecta borrados, reordenamientos y mezclas **antes** de descifrar nada (`VAULT_INTEGRITY_FAILED`).
5. **Rotación:** `WorkspaceKeyring.rotate(id)` sustituye la clave de un espacio; en el siguiente sellado solo cambian las piezas de ese espacio y la clave anterior se borra de memoria.
6. **Migración v1 → v2** al desbloquear, en cuatro pasos: descifrar v1, guardar una **copia previa** del sobre v1, sellar v2 y **verificarla releyéndola desde disco** (comparación canónica del contenido), y solo entonces borrar la copia. Si algo falla se restaura la v1 (`VAULT_MIGRATION_FAILED`). Si la app se cierra a mitad de camino, el siguiente desbloqueo detecta la copia y la restaura o la descarta según la v2 abra o no.

**Desviación respecto al plan.** El plan pedía un `.tkpv` automático antes de migrar. Un `.tkpv` necesita una contraseña que el usuario no da al desbloquear con biometría; por eso la copia previa es el sobre v1 original, cifrado con la misma Clave Raíz. Ofrece la misma garantía de reversión sin pedir nada nuevo.

**Respaldos.** `.tkpv` admite `tapkeypass-vault-v1` y `tapkeypass-vault-v2`; el formato forma parte del AAD, así que no se puede relabelar un respaldo. Al importar un v1 en una bóveda v2, sus credenciales entran al espacio por defecto.

**Límite conocido.** Sustituir el archivo completo por una copia antigua íntegra (rollback total) no se detecta en local: requiere un contador externo y se resolverá con el buzón de la Fase 4.

### 1.8. Salud de la Bóveda y Consulta de Filtraciones con Anonimato k (ADR-009)

- **Fortaleza:** `@zxcvbn-ts/core@4.3.0` con diccionarios `language-common`, `language-en` y `language-es-es`. Todo ocurre en el teléfono; los datos de la propia cuenta (servicio, dominio, usuario) se pasan como `userInputs` para penalizarlos.
- **Reutilización:** se agrupan las credenciales por `SHA-256(contraseña)` en memoria; nunca se guarda ni se muestra esa huella.
- **Puntuación:** cada cuenta parte de 100 y resta 50 (filtrada), 30 (débil), 25 (reutilizada), 10 (más de 365 días) y 10 (sin 2FA disponible). La nota es el promedio redondeado.
- **Filtraciones (opcional, lo inicia el usuario):** se calcula `SHA-1(contraseña)` en el teléfono; solo sale el prefijo de 5 caracteres hexadecimales hacia `https://api.pwnedpasswords.com/range/{prefijo}` con `Add-Padding: true`. El sufijo se compara en local. SHA-1 aquí no protege nada: es el identificador que exige ese protocolo; la privacidad la da el diseño por rango. El resultado (`breach.count`, `breach.checkedAt`) se guarda **dentro de la bóveda cifrada** y se descarta al cambiar la contraseña.
- **Errores:** si el servicio falla, se guarda lo revisado y se avisa (`BREACH_CHECK_FAILED`). La URL es una constante (sin SSRF).

## 2. Modelos de Datos Canónicos (Zod)

| Entidad | Ubicación | Propósito |
| :--- | :--- | :--- |
| `CredentialEntrySchema` | `packages/shared-types/src/core/credential.ts` | Credencial individual con `id` UUID, `serviceName`, `iconKey`, `accentColor`, `faviconUrl` HTTPS opcional, `domain`, `username`, `password`, `notes`, `tags`, `favorite` y timestamps ISO-8601. |
| `VaultDocumentSchema` | `packages/shared-types/src/core/credential.ts` | Bóveda heredada (`version: 1`, `vaultId`, `revision`, `entries`); solo se lee para migrar o importar. |
| `WorkspaceSchema` | `packages/shared-types/src/core/vault-v2.ts` | Espacio: `id`, `name`, `color`, `icon`, `kind` (`personal`, `client`, `team`) y fechas. |
| `VaultItemSchema` | `packages/shared-types/src/core/vault-v2.ts` | Unión discriminada por `type`: `login` (campos de `CredentialEntry` + `workspaceId`, `passwordChangedAt`, `breach`), `secure_note` (`title`, `body`) y `api_secret` (`name`, `secret`, `environment`, `endpoint` HTTPS, `expiresAt`, `notes`). |
| `VaultDocumentV2Schema` | `packages/shared-types/src/core/vault-v2.ts` | `version: 2`, `vaultId`, `revision`, `workspaces` (1–64) e `items` (hasta 10 000), con identificadores únicos y sin elementos huérfanos. |
| `SealedVaultV2Schema` | `packages/shared-crypto/src/protocol/vault-v2-cipher.ts` | Sobre en disco: claves de espacio envueltas, metadatos y elementos cifrados por separado, y `manifestMacB64`. |
| `EncryptedVaultBackupSchema` | `packages/shared-types/src/core/credential.ts` | Archivo `.tkpv` (v1 o v2) cifrado con Argon2id + AEAD. |
| `PairingQrPayloadSchema` | `packages/shared-types/src/protocol/pairing.ts` | Contrato estricto del código QR efímero con TTL máximo de 120 s. |
| `EncryptedFrameSchema` | `packages/shared-types/src/protocol/messages.ts` | Envoltorio cifrado opaco que atraviesa el relay. |
| `DecryptedChannelMessageSchema` | `packages/shared-types/src/protocol/messages.ts` | Unión discriminada de comandos internos (`ready_for_credential`, `credential_inject`, `injection_ack`, `ping`, etc.; la bóveda nunca viaja por este canal, ver ADR-004). |

---

## 3. Cobertura de Seguridad: OWASP Top 10 + MASVS + MV3

| Amenaza / Categoría | Mitigación Implementada en TapKeyPass |
| :--- | :--- |
| **A01 Broken Access Control** | Salas del relay limitadas a máximo 2 roles (`extension` y `mobile`). Un tercer cliente recibe `ROLE_ALREADY_OCCUPIED`. |
| **A02 Cryptographic Failures** | Sin algoritmos débiles ni cifrados caseros. Librerías `@noble/*` auditadas, PQ híbrido `ML-KEM-1024 + X25519` con agilidad y anti-downgrade, `XChaCha20-Poly1305`, `Argon2id`, comparación en tiempo constante y `zeroize()`. |
| **A03 Injection / XSS** | Validación Zod en cada entrada; esquemas `javascript:`/`data:`/`chrome:` bloqueados en `extractHostname`; Content Script jamás usa `innerHTML` con datos de usuario ni `eval()`. |
| **A04 Insecure Design** | Modelo de amenazas STRIDE aplicado: anti-replay (`±30 s` + caché `msgId`), pinning anti-MITM en QR y anti-phishing de doble capa (`eTLD+1`). |
| **A05 Security Misconfiguration** | `@fastify/helmet` en relay, `perMessageDeflate: false` (anti-CRIME/BREACH), CSP estricta en Manifest V3 (`script-src 'self'; object-src 'none'`), permisos mínimos (`activeTab`, `storage`, `scripting`). |
| **A06 Vulnerable Components** | Versiones exactas fijadas en todos los `package.json`, lockfile verificado con políticas de cadena de suministro `pnpm` y auditoría `pnpm audit --audit-level=high`. |
| **A07 Identification & Auth Failures** | Desbloqueo, envío, revelado y copia protegidos por biometría o PIN del sistema; un teléfono sin bloqueo de pantalla se rechaza (`DEVICE_NOT_SECURED`). Autenticación mutua de dispositivos con firmas híbridas ML-DSA-87 + Ed25519 y código de seguridad confirmado por el usuario. |
| **A08 Software & Data Integrity** | Etiqueta Poly1305/GCM sobre ciphertext + AAD + validación estricta de esquemas Zod antes y después del descifrado. En la bóveda v2, MAC del manifiesto (HMAC-SHA256) contra borrado o mezcla de piezas y migración verificada con reversión. |
| **A09 Logging & Monitoring Failures** | Logging estructurado Pino con redacción explícita de `authorization`, `cookie`, `ciphertextB64`, `password` y `username`. |
| **A10 SSRF** | El relay no realiza peticiones HTTP salientes; favicons opcionales restringidos a `https://` y catálogo principal 100% SVG offline. La única petición saliente del móvil (consulta de filtraciones, opcional) va a una URL constante y solo lleva 5 caracteres de un hash. |
| **OWASP MASVS (Móvil)** | Clave maestra y semilla de identidad únicamente en Keychain/Keystore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), lista de confianza sellada, cero uso de `AsyncStorage`, CSPRNG nativo con `expo-crypto`, borrado de RAM al bloquear, bloqueo de capturas (MASVS-PLATFORM) y portapapeles con borrado automático (MASVS-STORAGE). |

---

## 4. Guía de Escalabilidad del Relay Server

Actualmente `RelaySessionHub` opera en memoria en un único nodo Fastify, ofreciendo latencias internas por debajo de **2 ms** y soportando miles de sesiones concurrentes ligeras. Para escalar horizontalmente a decenas de miles de usuarios simultáneos:

1. **Terminación TLS 1.3 en borde:** Desplegar detrás de Cloudflare, AWS ALB o Nginx con soporte WebSocket `wss://` y HSTS preload.
2. **Enrutamiento distribuido multi-nodo (Redis Pub/Sub o NATS):** Sustituir el mapa local de sockets por un adaptador pub/sub suscrito al canal `tkp:session:<sessionId>`, conservando intacto el contrato Zero-Knowledge (Redis/NATS solo transportan `EncryptedFrame` opacos).
3. **Observabilidad:** Exportar métricas agregadas no-PII de `/health` (`activeSessions`, `connectedPeers`, `routedFrames`) hacia Prometheus / OpenTelemetry y alertas de tasa de errores `RATE_LIMITED` o `ROLE_ALREADY_OCCUPIED`.

---

## 5. Autenticación 2FA TOTP (RFC 6238), EAS Build y Despliegue TLS 1.3

### 5.1. Generador 2FA TOTP sin dependencias externas
Implementado en `packages/shared-crypto/src/core/totp.ts` directamente sobre `@noble/hashes` (`HMAC-SHA1`, `HMAC-SHA256`, `HMAC-SHA512`), con decodificador Base32 RFC 4648, analizador de enlaces `otpauth://totp/...`, borrado inmediato de la clave secreta en RAM (`zeroize`) y validación contra los vectores oficiales del **RFC 6238 Apéndice B**.

### 5.2. Contenedor Endurecido, Terminación TLS 1.3 y CI/CD
- **Imagen Docker multi-stage (`apps/relay-server/Dockerfile`):** ejecuta bajo usuario no-root `node`, solo dependencias de producción (`pnpm deploy --prod`), `HEALTHCHECK` nativo sobre `/health` y cero secretos en capas.
- **Orquestación (`docker-compose.yml` + `infra/caddy/Caddyfile`):** `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, y perfil `--profile tls` con Caddy TLS 1.3 + HSTS preload para WebSockets `wss://`.
- **Pipeline CI/CD (`.github/workflows/ci.yml`):** ejecuta en cada PR/push `build`, `typecheck`, `lint`, `vitest`, `node --check`, `pnpm audit --audit-level=high`, pruebas E2E Playwright con la extensión MV3 real en Chromium y verificación de construcción Docker.

### 5.3. Estrategia de Rollback
Ante una regresión en producción:
1. Revertir el tag de la imagen `tapkeypass-relay` al SHA previo verificado en el registry.
2. Reiniciar el servicio con `docker compose --profile tls up -d --no-build`.
3. Verificar `/health` con `status: "ok"` y `zeroKnowledge: true`.

---

## 6. Sistema de Diseño y Tokens DTCG (ADR-005)

**Contexto.** La extensión y el móvil tenían paletas copiadas a mano en cada app (y clases sueltas de Tailwind como `text-teal-300`), sin modo claro y sin forma de comprobar el contraste. La marca elegida (Dirección B · «Llave») necesitaba una fuente única.

**Decisión.** Crear `packages/design-tokens` con:
1. **Fuente DTCG** en `tokens/` (paleta privada + tokens semánticos por esquema + fundamentos). Los componentes solo conocen nombres semánticos (`surface`, `brand`, `onBrand`, `dangerInk`…), nunca la paleta.
2. **Contrato cerrado**: `token-names.ts` enumera cada nombre y el esquema Zod es estricto; un token faltante o sobrante rompe el build.
3. **Auditoría WCAG AA en el build**: 48 combinaciones por esquema (texto 4.5:1, indicadores y foco 3:1). Si una falla, no se genera nada.
4. **Codegen versionado**: `src/generated/theme.ts` se versiona en git y una prueba verifica que coincide con la fuente DTCG (evita olvidos al regenerar).
5. **Sin dependencias nuevas**: el lector DTCG y los emisores son propios (unas 700 líneas con comentarios); Style Dictionary o Terrazzo habrían añadido una cadena de dependencias para un caso pequeño.

**Convención de sufijos.** Sin sufijo = relleno o indicador; `Soft` = fondo tintado; `Ink` = texto del mismo matiz; `on*` = texto sobre el relleno.

**Consecuencias.**
- Cambiar la marca es editar JSON y ejecutar `pnpm build`; la extensión, el móvil y los resaltados en la página cambian a la vez.
- El deck (`docs/presentacion/player.css`) es estático y copia los valores con un comentario de sincronización.
- **Tipografías empaquetadas** (SIL OFL 1.1, sin peticiones a terceros):
  - Extensión: `@fontsource/space-grotesk`, `@fontsource/ibm-plex-sans` y `@fontsource/ibm-plex-mono`, solo el subconjunto latino (≈100 KB en total). La CSP de MV3 solo admite fuentes del propio origen, por eso no se usa Google Fonts en línea.
  - Móvil: `expo-font` con `@expo-google-fonts/*`, importando cada peso por subruta (5 archivos). En React Native cada peso es una familia (`MOBILE_FONT_FAMILIES`): los estilos usan `fontFamily: theme.fonts.*` en vez de `fontWeight`. Si la carga falla, la app sigue con la fuente del sistema.

| Grupo | Tokens |
|---|---|
| `color.{light,dark}` | 29 colores semánticos por esquema |
| `font` | `display`, `body`, `mono` |
| `fontSize` | 11, 13, 15, 17, 20, 24, 32 px |
| `space` | 4, 8, 12, 16, 24, 32 px |
| `radius` | 6, 10, 12, 16, 9999 px |
| `duration` / `easing` | 120/200/320 ms · `standard`, `emphasized` |
| `touchTarget.min` | 44 px |

---

**Firmado por Ing. Heri Espinosa.**
