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
- Si el navegador revoca estando el teléfono desconectado, el teléfono no se entera hasta que el usuario lo revoca también. **Actualización Fase 4a:** la revocación ahora viaja también por el buzón cifrado (ADR-010), así que llega aunque el otro dispositivo esté apagado. El canal único activo sigue igual.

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

### 1.9. Buzón Cifrado en el Relay (ADR-010)

**Contexto.** El canal WebSocket exige que los dos dispositivos estén conectados a la vez. Revocaciones, y más adelante la replicación entre teléfonos y el compartir espacios, necesitan entrega diferida sin que el relay pueda leer nada.

**Decisión.**
1. **Persistencia:** PostgreSQL 17 con Prisma 7.10.1 (`prisma-client`, ESM, adaptador `@prisma/adapter-pg` sobre `pg`). El dominio (`MailboxService`) solo conoce puertos; hay un adaptador Prisma y otro en memoria, y la **misma batería de pruebas** corre contra los dos.
2. **Modelos:** `Account` (anónima), `Device` (identidad pública, clave KEM firmada, `pushToken`, `revokedAt`), `AuthChallenge`, `AccessToken` (solo hash), `MailboxItem` (`envelopeId` único, destinatario, remitente, tipo, sobre, `expiresAt`) y `RecoveryBackup`.
3. **Migraciones solo aditivas:** la inicial se generó con `prisma migrate diff --from-empty` y no contiene `DROP`. En Docker, el servicio `relay-migrate` (etapa `migrator`) ejecuta `prisma migrate deploy` antes de arrancar el relay.
4. **Reglas de depósito:** el remitente del sobre debe ser el dueño del token; marca de tiempo dentro de ±5 min; firma híbrida del remitente válida; destinatario activo; máximo 200 pendientes por destinatario (429). Un `envelopeId` repetido no duplica nada (idempotente).
5. **Recogida y acuse:** cada dispositivo solo ve y confirma **sus** elementos (sin IDOR). Los elementos caducan a los 14 días y una tarea periódica los purga.
6. **Sin base de datos:** si falta `DATABASE_URL` el relay usa memoria, lo registra como advertencia y `/health` lo dice (`mailbox: "memory"`).

**Rutas (`/v1`).** `POST /devices` · `POST /auth/challenge` · `POST /auth/token` · `PUT /devices/me/prekey` · `PUT /devices/me/push-token` · `DELETE /devices/me` · `GET /devices/:id/prekey` · `POST /mailbox` · `GET /mailbox` · `POST /mailbox/ack` · `PUT /recovery` · `POST /recovery/fetch` · `POST /recovery/delete`. CORS solo para orígenes permitidos (`chrome-extension://…`).

### 1.10. Sobre Sellado y Claves KEM de Buzón Firmadas (ADR-011)

- **Clave de buzón:** de una semilla de 32 bytes salen, con HKDF, un par ML-KEM-1024 y uno X25519. `prekeyId = SHA-256(mlKemPub ‖ x25519Pub)[0..16]`. Se firma con la identidad híbrida (dominio `kem-prekey`), vale 30 días y se renueva 7 días antes de caducar, conservando la semilla anterior para abrir lo pendiente. Las semillas viven en Keychain/Keystore (móvil) o selladas con AES-GCM no extraíble (extensión).
- **Sellado:** encapsulación híbrida hacia la clave del destinatario → `HKDF(salt = SHA-256(cabecera), info = tapkeypass:sealed-envelope:v1)` → XChaCha20-Poly1305 con la cabecera como AAD. El remitente firma (dominio `sealed-envelope`) `cabecera | nonce | SHA-256(texto cifrado)`.
- **Apertura:** primero se verifica la firma con la identidad **de confianza** del remitente, después se decapsula. Se rechazan destinatario equivocado, sobres viejos y cargas que no cumplan su esquema Zod (`ENVELOPE_INVALID`).
- **Separación de dominios de firma:** `kem-prekey`, `mailbox-register`, `mailbox-auth` y `sealed-envelope` se suman a los de la Fase 2; una firma de un contexto no sirve en otro.
- **Revocación por buzón:** carga `trust_revocation`. Un dispositivo solo puede revocar **su propio** vínculo (`revokedDeviceId` = remitente); los sobres de remitentes desconocidos se descartan y se confirman para no acumularse.

### 1.11. Autenticación por Reto sin Contraseñas (ADR-012)

1. **Registro:** el dispositivo envía su identidad pública y su clave de buzón, firmados (dominio `mailbox-register`, prueba de posesión, frescura ±5 min).
2. **Reto:** `POST /auth/challenge` devuelve un reto aleatorio de un solo uso (60 s). También se devuelve para dispositivos desconocidos: el relay no revela quién existe.
3. **Token:** el reto firmado (dominio `mailbox-auth`) se canjea por un token opaco de 32 bytes que dura 15 min. En la base solo se guarda `SHA-256(token)`; el consumo del reto ocurre dentro de una transacción.
4. **Revocar en el relay:** `DELETE /devices/me` marca el dispositivo como revocado; desde ahí no recibe ni deposita nada.

### 1.12. Kit de Recuperación de 24 Palabras (ADR-013)

- **Código:** BIP-39 de 24 palabras (`@scure/bip39@2.5.0`, mismo autor auditado que `@noble`), listas en español e inglés, 256 bits de entropía del CSPRNG. Al escribirlo no importan mayúsculas ni acentos; se detecta el idioma.
- **Derivación:** `HKDF(entropía)` produce `recoveryId` (16 B, localizador) y `authKey` (32 B, autorización). Por separado, `Argon2id(código canónico, salt aleatorio)` produce la clave que envuelve la Clave Raíz (XChaCha20-Poly1305; el idioma, los parámetros y el salt van en el AAD).
- **Contenido de la copia:** Clave Raíz envuelta + bóveda v2 sellada tal cual está en disco (las Claves de Espacio ya van envueltas con la Raíz).
- **Relay:** guarda la copia y `SHA-256(authKey)`; compara en tiempo constante. Código erróneo y copia inexistente responden **el mismo 404**. Tamaño máximo 8 MiB.
- **Restaurar:** se abre la bóveda completa (MAC del manifiesto incluido) **antes** de instalar nada; si el teléfono ya tiene bóveda, se pide confirmación explícita (`RECOVERY_OVERWRITE_REQUIRED`).
- **Actualización automática:** con la recuperación activa, la copia se vuelve a subir 5 s después de cada cambio de la bóveda.

### 1.13. Avisos Push sin Contenido (ADR-014)

- `expo-notifications@58.1.11` en el móvil; el relay llama a Expo Push en una URL fija con 5 s de límite y sin reintentos (no hay SSRF ni bloqueo del depósito).
- El aviso dice solo «Nuevo aviso cifrado». Al tocarlo, la app recoge el buzón cifrado.
- Desactivado por defecto en el relay (`RELAY_PUSH_ENABLED=false`) y opcional para el usuario (interruptor «Avisos del buzón»). Requiere un `projectId` de EAS para obtener el token.

### 1.14. Decisiones de Cadena de Suministro (Fase 4a)

- **`allowBuilds` para `@prisma/engines` y `prisma`** en `pnpm-workspace.yaml`: pnpm bloquea scripts de instalación por defecto y Prisma necesita el suyo para descargar el motor de esquema. Se permiten solo esos dos.
- **Override `effect: 3.22.6`:** `@prisma/config@7.10.1` fija `effect@3.20.0`, afectado por un ReDoS de severidad alta (GHSA-7589-6fvf-x4pw). El override deja la auditoría sin High/Critical; se retirará cuando Prisma actualice.
- **Overrides `mysql2: 3.27.0`, `node-forge: 1.5.0` y `parse5: 8.1.1`:** corrigen avisos de severidad alta en dependencias indirectas (Prisma, la CLI de Expo y `web-ext`). El motivo de cada uno está en `pnpm-workspace.yaml`.
- **Excepción de auditoría para `domutils@3.2.2`** (`auditConfig.ignoreGhsas`, GHSA-42h4-gpjh-8xhf y GHSA-67qx-9g9r-35qr): la corrección solo existe en la 4.x, incompatible con `css-select` 5 y `cheerio` 1.2.0 (rompe `lint:firefox`). La app no ejecuta el código afectado. Se retirará cuando `cheerio` y `react-native-svg` admitan la 4.x; el resto de avisos altos sigue bloqueando el CI.
- **`passThroughEnv: ["TEST_DATABASE_URL"]`** en la tarea `test` de Turborepo: sin él, la variable se filtra y la batería contra PostgreSQL se omite en silencio.
- **Cliente Prisma generado** en `apps/relay-server/src/generated/` (ignorado por git y ESLint); se regenera en `dev`, `build`, `typecheck` y `test`.

**Límites conocidos (Fase 4a).**
- La app móvil no se ha probado todavía en un dispositivo físico; el push necesita un `projectId` de EAS.
- La copia de recuperación se guarda en el relay configurado en `EXPO_PUBLIC_RELAY_URL`.
- Registrar primero el `deviceId` de otro dispositivo solo provoca denegación de servicio: el relay exige firma de la identidad, así que no permite suplantarlo.
- La sustitución completa de la bóveda local por una copia antigua íntegra sigue sin detectarse en local.
- Varios teléfonos con la misma bóveda y compartir espacios: resuelto en la Fase 4b (ADR-015 y ADR-016).

### 1.15. Teléfonos Vinculados y Tarjeta de Contacto (ADR-015)

**Contexto.** La Fase 4a dejó un buzón cifrado, pero cada teléfono tenía su propia bóveda. Hacía falta presentar dos teléfonos que no se conocen sin cuentas ni contraseñas, y sin confiar en el relay.

**Decisión.**
1. **Tarjeta de contacto (QR):** `tkp://contact?v=1&p=link|share&r=<relay>&d=<deviceId>&f=<huella>&c=<código>&x=<caducidad>&n=<nombre>`. La huella es `SHA-256` de la identidad pública. El código tiene 16 bytes aleatorios, caduca a los 10 minutos y solo vive en la memoria del teléfono que muestra el QR.
2. **Quien escanea fija la identidad:** pide al relay la identidad del dueño de la tarjeta y la acepta solo si su huella coincide con la del QR.
3. **Quien muestra el QR autentica a quien escribe:** el primer sobre lleva `HMAC-SHA256(código, propósito | dueño | remitente | huella del remitente)`. Como el código nunca pasó por el relay, este no puede fabricarlo ni cambiar la identidad del remitente. Una tarjeta sirve una sola vez.
4. **Confirmación humana:** ambos teléfonos muestran el mismo código de seguridad de 30 dígitos, como en la Fase 2. Aprobar exige biometría.
5. **Qué recibe el teléfono nuevo:** por cada espacio, su registro firmado (con él como dueño), la Clave de Espacio y todos los elementos. La Clave Raíz **no** viaja: cada teléfono guarda las Claves de Espacio envueltas con su propia Raíz de Keychain/Keystore.
6. **Lista de vinculados:** el sobre `linked_phones` lleva el conjunto completo con versión creciente. Desvincular un teléfono rota las claves de sus espacios y le envía una revocación; lo que ya tenía queda en él.

### 1.16. Espacios Compartidos, Roles y Rotación de Clave (ADR-016)

1. **Registro de miembros firmado:** `{workspaceId, version, keyEpoch, issuedAt, signerDeviceId, members[{deviceId, label, identity, role}]}` firmado en el dominio `workspace-roster`. Se acepta solo si lo firma un dueño del registro vigente (o, la primera vez, quien nos presentó) y si su versión es mayor. Un editor no puede ascenderse y el relay no puede añadir miembros.
2. **Roles:** `owner` (todo, incluido invitar y sacar), `editor` (crear, modificar y borrar elementos) y `viewer` (solo leer). Cada teléfono los aplica al recibir: descarta lotes de lectores y metadatos del espacio que no firme un dueño.
3. **Lotes de cambios:** `WorkspaceChangeSet {upserts, deletions, workspace?}` cifrado con XChaCha20-Poly1305 y la Clave de Espacio, con AAD `workspaceId | época | batchId`. Ese lote va además dentro de un sobre sellado y firmado para cada miembro. Cada lote mide como máximo 160 KiB sin cifrar.
4. **Conflictos:** gana la última escritura por elemento (`updatedAt`). Las lápidas de borrado se guardan 30 días (máximo 5 000) y solo ganan si son estrictamente posteriores. Mover un elemento produce un borrado en el origen con la marca del movimiento y un alta en el destino. Solo un teléfono vinculado puede traer un elemento que ya existe en otro espacio.
5. **Invitar no entrega nada:** la invitación solo lleva el nombre y el color del espacio. La clave y los elementos viajan cuando la otra persona acepta.
6. **Sacar a un miembro:** se genera una Clave de Espacio nueva (época + 1), se reparte solo a los que quedan y la anterior se guarda 14 días para abrir lotes que ya estaban en camino. Lo que el miembro ya vio no se puede borrar de su teléfono.
7. **Estado de sincronía:** documento sellado aparte (`tapkeypass.vault-sync.enc.json`) con su propia clave en Keychain/Keystore. Lo recibido se aplica en un solo sellado de la bóveda (`VaultService.applyRemoteChanges`).
8. **Buzón lleno:** si el relay responde 429 al enviar, se reintenta cada 3 s durante un minuto mientras el otro teléfono recoge su buzón.
9. **Dependencia nueva aprobada:** `qrcode@1.5.4` (y `@types/qrcode@1.5.6`) en la app móvil, la misma versión que ya usaba la extensión. Solo calcula la matriz; el dibujo se hace con `react-native-svg` usando siempre los colores claros de la marca, porque un QR invertido falla en muchas cámaras.

**Límites conocidos (Fase 4b).**
- Un espacio compartido llega solo al teléfono invitado, no a los otros teléfonos vinculados de esa persona.
- Si dos dueños cambian los miembros a la vez con la misma versión, cada teléfono conserva la primera que recibió.
- Dos ediciones simultáneas del mismo elemento: queda la de `updatedAt` más reciente (según el reloj de cada teléfono).
- Todo el tráfico entre teléfonos usa el relay de la app (`EXPO_PUBLIC_RELAY_URL`); una tarjeta de otro relay se rechaza.
- Después de restaurar con el kit de recuperación hay que volver a vincular los teléfonos y pedir de nuevo los espacios compartidos.
- Desvincular un teléfono no borra lo que ya tenía.
- Probado con la criptografía real y un relay simulado, más PostgreSQL real para los tipos de sobre. Todavía no se probó en teléfonos físicos.

### 1.17. Guardar en el Teléfono un Acceso Escrito a Mano (ADR-017)

**Contexto.** Hasta la Fase 4 solo se podía llenar un formulario con lo que ya estaba en la bóveda. Una cuenta creada o una contraseña cambiada en el navegador había que copiarla a mano al teléfono.

**Decisión.**
1. **Captura solo de lo escrito a mano:** el Content Script lee el usuario y la contraseña al enviar el formulario (evento `submit`, clic en el botón de envío o Enter, todos con `isTrusted`). Descarta la contraseña que escribió TapKeyPass (se marca al inyectarla), las de más de 512 caracteres y los registros cuya confirmación no coincide.
2. **Origen tomado del navegador:** el Service Worker acepta la captura solo del marco principal de una pestaña (`sender.frameId === 0`) y usa `sender.url`, nunca lo que diga la página. Solo HTTPS, o HTTP en el propio equipo (`localhost`, `127.0.0.1`, `[::1]`).
3. **La contraseña vive solo en memoria del Service Worker**, como máximo 120 s (`SAVE_OFFER_TTL_MS`). El estado público que ve el Popup lleva el sitio y el usuario, nunca la contraseña. Al enviarla, descartarla o caducar se borra la referencia.
4. **Decisión del usuario:** en un aviso propio dentro de la página (shadow DOM cerrado que solo acepta clics y teclas reales) o en la tarjeta «Acceso nuevo» del Popup. Si el teléfono no está conectado, la oferta queda «en espera» y se envía sola al restablecerse el canal.
5. **Mensajes nuevos del canal cifrado:** `save_credential_offer` (extensión → teléfono, con usuario y contraseña) y `save_credential_result` (teléfono → extensión, solo `saved`, `updated` o `dismissed`).
6. **En el teléfono** (`captured-login.ts`, módulo puro): si existe un inicio de sesión del mismo sitio (host exacto o mismo dominio registrable) con el mismo usuario, se propone actualizar su contraseña. Si la contraseña es igual, no se hace nada. Si no existe, se crea uno nuevo con el nombre del catálogo o del dominio. **Nunca** se toca una credencial de otro sitio. Guardar exige biometría y no se permite en espacios donde el usuario es lector. Con la bóveda bloqueada la oferta se rechaza al instante.

**Límites conocidos.**
- Si el navegador suspende el Service Worker (unos 30 s sin actividad) mientras la oferta espera, se pierde. Es preferible a guardar la contraseña en cualquier almacenamiento.
- Los formularios que no usan `submit` ni un botón de envío (por ejemplo, un `div` con evento de clic) no se capturan.
- Solo se captura en el marco principal: un formulario dentro de un `iframe` no ofrece guardar.

### 1.18. Código 2FA al Navegador y Registro Asistido (ADR-018)

1. **Código 2FA (`totp_inject`):** el teléfono calcula el código vigente justo después de la biometría y envía el código, el dominio de la cuenta y su identificador. El secreto TOTP nunca sale del teléfono. La extensión comprueba el dominio dos veces (Service Worker y Content Script) y, si no coincide, **no hay forma de forzarlo**: a diferencia de la contraseña, el código 2FA no tiene la opción «inyectar de todos modos».
2. **Detección del campo de código:** campo único con `autocomplete="one-time-code"` o con señales (`otp`, `2fa`, `código`, `verif`, `inputmode="numeric"`, longitud 6–8), o de 4 a 8 cajitas de un dígito seguidas. Los campos de código se excluyen de los candidatos a usuario. El resumen de campos gana `hasOtpField` (con valor por defecto `false`, compatible con versiones anteriores).
3. **Registro asistido:** cuando la pestaña preparada es un formulario de registro, la bóveda del teléfono ofrece «Crear cuenta». El teléfono genera una contraseña CSPRNG de 24 caracteres, **la guarda primero** en la bóveda y después la envía con el mismo `credential_inject` de siempre, que rellena contraseña y confirmación. La contraseña inyectada queda marcada, así que el envío del formulario no vuelve a ofrecer guardarla.

### 1.19. Experiencia en la Página, Atajo, Menú y Activación por Sitio (ADR-019)

1. **Botón propio dentro de los campos:** un botón de 24 px con el isotipo de la marca, dibujado en un shadow DOM cerrado sobre el borde derecho del campo. Solo responde a clics reales (`isTrusted`) y se recoloca al desplazar o redimensionar.
2. **Atajo de teclado `Alt+Shift+K`** (`commands.fill-credential`) y **menú contextual** «Rellenar con TapKeyPass» (permiso `contextMenus`). Ambos preparan la pestaña desde la que se usaron, igual que el botón del Popup.
3. **Privilegio mínimo por defecto:** sin `<all_urls>` ni Content Script fijo. El script entra solo con `activeTab` (gesto del usuario). Si el usuario activa un sitio desde el Popup, el navegador le pide permiso para ESE origen (`optional_host_permissions`) y se registra el Content Script dinámico `tapkeypass-auto` solo para los orígenes concedidos. Quitar el permiso lo desregistra (`permissions.onRemoved`).
4. **Textos de la extensión en `_locales` (es/en):** nombre, descripción, atajo y menú; idioma por defecto `es`. Los textos dentro de la página siguen el idioma del navegador.

### 1.20. Versión para Firefox (ADR-020)

1. **Mismo código, otro manifiesto:** `scripts/build-firefox.mjs` copia `dist/` en `dist-firefox/` y solo transforma el manifiesto: `background.scripts` en lugar de `service_worker`, identificador fijo `browser_specific_settings.gecko.id`, versión mínima 142 y `data_collection_permissions: { required: ['none'] }`, que AMO exige (TapKeyPass no recoge datos).
2. **Desviación del plan:** el plan preveía un puerto `ExtensionRuntimePort` para adaptar `chrome.*` y `browser.*`. Firefox MV3 expone `chrome.*` con promesas, así que el puerto no aportaba nada (YAGNI). Si una API llega a diferir, se añadirá en ese punto.
3. **Validación oficial:** `web-ext@10.10.0` (dependencia de desarrollo aprobada) con `pnpm --filter @tapkeypass/extension lint:firefox`, también en CI. Resultado: 0 errores y 5 avisos, todos de dependencias empaquetadas: 3 × `DANGEROUS_EVAL` por la prueba de `new Function` de Zod (desactivada en tiempo de ejecución por el modo `jitless`) y 2 × `UNSAFE_VAR_ASSIGNMENT` por `innerHTML` interno de React DOM en el Popup.
4. **Zod en modo `jitless`** (`src/common/zod-jitless.ts`, importado primero en Popup, Service Worker y Content Script): evita que la CSP de Manifest V3 registre una violación en cada contexto por esa prueba de Zod.

**Límites conocidos (Fase 5a).** La versión para Firefox pasa la validación de Mozilla, pero todavía no se probó de punta a punta en Firefox; las pruebas e2e se ejecutan en Chromium.

### 1.21. Llaves de Acceso con el Teléfono como Autenticador (ADR-021)

**Contexto.** Los sitios migran de contraseñas a llaves de acceso (WebAuthn). Sin soporte, TapKeyPass dejaría fuera justo las cuentas más seguras. El plan pedía empezar con una prueba de concepto: la prueba e2e la valida en Chromium con un sitio que verifica de verdad.

**Decisión.**
1. **El teléfono es el autenticador** (`packages/shared-crypto/src/protocol/webauthn-authenticator.ts`):
   - Una clave P-256 por llave, del CSPRNG, con `@noble/curves@2.5.0` (ya era dependencia: no se instaló nada nuevo).
   - Firma ES256 en DER y atestación `none`.
   - Datos del autenticador con flags UP, UV, BE y BS, contador 0 y AAGUID propio `876cf6f6-e489-4159-b0d7-7554415baa72`.
   - Codificador CBOR mínimo propio (`core/cbor.ts`), solo de escritura, probado con los vectores del RFC 8949.
2. **El teléfono construye `clientDataJSON`** a partir del origen y el reto, y solo firma eso. Nunca firma un hash que le llegue de fuera, así que no puede producir firmas para un origen que no comprobó.
3. **Regla real de WebAuthn para el `rpId`** (`isValidWebAuthnRpId` en `shared-types`):
   - Solo el host o un dominio padre suyo.
   - Nunca un sufijo público ni una IP.
   - Solo HTTPS o `http://localhost`.
   - **Desviación del plan:** el plan proponía `evaluateDomainMatch`, que acepta cualquier subdominio del mismo sitio. Sería más laxo que el navegador (`www.ejemplo.com` podría pedir llaves de `login.ejemplo.com`). Se aplica en el Service Worker y otra vez en el teléfono.
4. **La llave vive en la bóveda** como elemento `passkey`: la clave privada va cifrada con la Clave de Espacio y se replica a los teléfonos vinculados (por eso BE/BS = 1). Crear o usar una llave exige biometría.
5. **Extensión, solo si el usuario lo activa.** El ajuste «Llaves de acceso con el teléfono» está desactivado por defecto. Al activarlo se registran dos scripts en `document_start`, solo en los sitios HTTPS activados y en `localhost`:
   - `passkey-main.js` (4,7 KB, mundo de la página): envuelve `navigator.credentials.create/get`.
   - `passkey-bridge.js` (0,65 KB, mundo aislado): habla con el Service Worker.

   Ninguno de los dos incluye Zod ni la criptografía. El SW toma el origen de `sender.url` y valida todo con Zod.
6. **Respaldo al navegador (`fallback`):** el interceptor llama al método original en estos casos:
   - el ajuste está apagado;
   - no hay canal con el teléfono;
   - el teléfono no tiene llaves del sitio;
   - el usuario elige «Usar otro método»;
   - la petición supera los límites del teléfono;
   - la petición es condicional (autocompletado del navegador);
   - el sitio no admite ES256 o exige el autenticador del propio equipo.
7. **Errores de WebAuthn:** cancelar o caducar produce `NotAllowedError`. Una llave excluida produce `InvalidStateError`, y solo después de que el usuario lo confirme en el teléfono, para que una página no pueda sondear en silencio qué cuentas existen.
8. **Mensajes nuevos del canal cifrado:**
   - `passkey_request`: reto, `rpId`, origen, usuario, listas de llaves y ventana de espera de 30 s a 2 min.
   - `passkey_response`: atestación, firma o decisión del usuario.

   La clave privada nunca viaja.

**Límites conocidos (Fase 5b).**
- Solo ES256. Si un sitio exige otro algoritmo, se usa el método del navegador.
- Si la página aborta la operación (`AbortSignal`), el teléfono no se entera: si el usuario aprueba después, la llave creada queda en la bóveda sin que el sitio la conozca (puede borrarse a mano).
- Solo marco principal: las llaves pedidas desde un `iframe` las atiende el navegador.
- No admite extensiones de WebAuthn como `prf` o `largeBlob`; `credProps` responde `rk: true`.
- Si el Service Worker acaba de despertar y el canal todavía no está listo, la petición pasa al método del navegador.
- Probado con un teléfono simulado que usa el autenticador real; todavía no en un teléfono físico.

### 1.22. Sitio Público Estático, Sin Cookies y con Afirmaciones Verificables (ADR-022)

**Contexto.** El plan pide un sitio público en `apps/web` con Next.js, next-intl y Serwist, con textos propios, SEO completo y Lighthouse de 95 o más. Cada afirmación de marketing debe estar respaldada por código o por una prueba.

**Decisiones.**
1. **Next.js 16.5.1 + next-intl 4.17.2 + Serwist 9.6.0 (`@serwist/turbopack`).** Next 16 compila con Turbopack por defecto y `@serwist/next` es un plugin de webpack. Por eso se usa la variante de Serwist para Turbopack, que compila el service worker con esbuild desde un route handler (`app/serwist/[path]/route.ts`). Se fija `useNativeEsbuild: true` para usar el `esbuild` fijado (0.28.2, ya presente en el lockfile) y no depender de `esbuild-wasm`. Se eligieron `next@16.5.1` y `next-intl@4.17.2`, no las publicadas uno o dos días antes, para respetar `minimumReleaseAge` sin añadir excepciones.
2. **MUI pospuesto a la Fase 7 (decisión del usuario).** El acordeón de preguntas es `<details>`/`<summary>` nativo y las pestañas son un componente propio con el patrón WAI-ARIA `tabs`. Sin MUI ni Emotion no hay CSS-in-JS en el cliente. MUI llegará con la consola de administración, donde DataGrid y similares sí se justifican.
3. **Render 100 % estático.** Las 37 rutas se generan en el build con `generateStaticParams` y `setRequestLocale`. Solo hay tres componentes de cliente: menú móvil, pestañas y botón de imprimir. Al cliente únicamente se envían los textos de `Common` y `Nav`.
4. **Sin cookies.** `localeCookie: false` en next-intl: el idioma lo decide la URL (`/es`, `/en`) y, en la raíz, `Accept-Language`. Sin analítica ni scripts de terceros. La e2e comprueba en las 24 páginas que no se crea ninguna cookie.
5. **CSP con `'unsafe-inline'` en `script-src`.** Next inserta scripts en línea para hidratar. Con render estático no hay `nonce` por petición: usarlo obligaría a renderizar en el servidor cada vez. El riesgo queda acotado porque no hay formularios, contenido de usuarios ni scripts de terceros, `default-src 'self'` bloquea todo recurso externo y `frame-ancestors 'none'` impide incrustar el sitio. El JSON-LD se serializa escapando `<`, `>`, `&`, U+2028 y U+2029.
6. **Afirmaciones verificables.** `src/core/claims.ts` declara, para cada afirmación de la página de Seguridad, sus rutas de evidencia en el repositorio. `claims.test.ts` exige que todas existan y que cada afirmación incluya al menos una prueba (`*.test.ts` o `*.spec.ts`). Los parámetros criptográficos que muestra el sitio (`TKP-KEM1024-X25519`, `TKP-SIG-MLDSA87-ED25519`, AEAD, KDF, caducidad del buzón) se leen de `@tapkeypass/shared-types`, no se escriben a mano.
7. **Planes honestos.** Una función solo figura como incluida si existe en el código. Los planes de pago muestran «Precio por anunciar» y los que dependen de la Fase 7 aparecen «En desarrollo». La matriz vive en `apps/web/src/core/plans.ts` y en la Fase 7 debe pasar a `packages/shared-types` para que el relay aplique las cuotas.
8. **`reloadOnOnline={false}` en `SerwistProvider`.** Durante una navegación sin red, Chrome puede emitir un evento `online` espurio, con `navigator.onLine` aún en `false`. Con la recarga automática, Serwist recargaba la página anterior y cancelaba la navegación del usuario, que nunca llegaba a la página «sin conexión». El fallo se detectó en la e2e y se diagnosticó registrando eventos de la Navigation API.
9. **Scripts de instalación denegados.** `@swc/core` (de Serwist y next-intl) y `@parcel/watcher` (del extractor de next-intl, que no se usa) quedan en `allowBuilds: false`: sus binarios llegan como dependencias opcionales por plataforma y no hace falta ejecutar código de terceros durante `pnpm install`.

**Límites conocidos (Fase 6).**
- Lighthouse no se ha medido: hacerlo requiere una dependencia nueva, pendiente de aprobación. Como referencia, medido con Playwright sobre el build local: la portada carga unos 356 KB (169 KB de JS, 105 KB de fuentes y 56 KB de precargas RSC de los enlaces) y su LCP local es de unos 380 ms.
- El PDF del modelo de seguridad se obtiene con «Imprimir o guardar como PDF» del navegador (estilos `@media print`); no se genera un PDF en el build.
- Los documentos legales son borradores marcados como tales; necesitan revisión legal y los datos del responsable.
- El contacto y el enlace al código fuente dependen de `NEXT_PUBLIC_CONTACT_EMAIL` y `NEXT_PUBLIC_SOURCE_URL`; sin ellas, el sitio oculta esos enlaces.
- `@serwist/turbopack` arrastra `semver@7.8.5`, con un aviso moderado de ReDoS al interpretar rangos (corregido en `semver@7.8.6`). Solo se ejecuta durante el build y con rangos fijos, nunca con datos de usuarios.

### 1.23. Planes, Políticas de Organización y Administración del Relay (ADR-023)

**Contexto.** La Fase 7 pide planes con derechos aplicados en el relay y políticas para instalaciones propias. El relay no ve el contenido y no conoce personas, solo dispositivos con un `accountId` aleatorio cada uno.

**Decisiones.**
1. **Matriz única en `shared-types`.** `plans.ts` pasa de `apps/web` a `packages/shared-types`. El sitio, el relay y las apps leen la misma matriz, y `apps/web/src/core/plans.ts` se elimina.
2. **Limitar por tipo de sobre, no por contenido.** `MAILBOX_KIND_FEATURE` asigna una función a cada tipo de sobre del buzón (`phoneSync` o `sharedWorkspaces`), y la subida de recuperación exige `onlineRecovery`. Revocar, salir de un espacio, autenticarse y leer o borrar la propia recuperación nunca se limitan: un plan no puede dejar a nadie sin control sobre sus datos.
3. **Plan por Strategy.** `PlanResolverPort.planFor(deviceId)`. Hoy `StaticPlanResolver(RELAY_DEFAULT_PLAN)`, con `enterprise` por defecto para no cambiar el comportamiento de las instalaciones existentes. En la Fase 7b se sustituye por un resolvedor por organización sin tocar los casos de uso.
4. **Políticas validadas al arrancar.** Todas las variables `RELAY_POLICY_*` pasan por Zod: CIDR con `isIP`, franja `HH:MM-HH:MM` que no empieza y termina a la misma hora, zona IANA comprobada con `Intl`, días `mon…sun` y bloqueo de 15 a 120 s. Un valor inválido detiene el arranque: una política escrita mal nunca se ignora en silencio.
5. **`trustProxy` acotado.** Antes era `true`: cualquier cliente podía enviar `X-Forwarded-For` y elegir su IP, lo que anulaba tanto la lista de redes como el límite de tasa. Ahora solo se confía en `RELAY_TRUSTED_PROXIES`, que por defecto son `loopback`, `linklocal` y `uniquelocal` (el Caddy del docker-compose). Una prueba inyecta una cabecera falsa desde una IP pública y comprueba el rechazo.
6. **Franja horaria con salida de emergencia.** La franja solo afecta al canal en vivo, al alta y a la sincronía. Revocar y recuperar siguen disponibles fuera de horario. La franja puede cruzar la medianoche (`22:00-06:00`) y los días se evalúan en la zona configurada.
7. **Aprobación de dispositivos.** Con `RELAY_POLICY_DEVICE_APPROVAL=true`, un alta nueva queda `pending`. La autenticación responde `DEVICE_PENDING_APPROVAL` solo tras verificar la firma, así no hay oráculo de estado. Un dispositivo pendiente no recibe sobres y su prekey no se entrega. La migración `20261216000000_device_approval` añade la columna con valor por defecto `approved` y no es destructiva.
8. **API de administración sin secreto en el entorno.** `RELAY_ADMIN_TOKEN_SHA256` guarda el SHA-256 del token, que se compara en tiempo constante. Sin la variable las rutas no existen (404), y la API también pasa por la lista de redes.
9. **Suite obligatoria.** Con `RELAY_POLICY_REQUIRE_KEM1024=true`, el hub rechaza ofertas `TKP-KEM768-X25519` con `relay_error POLICY_DENIED`. Complementa el anti-downgrade criptográfico: el cliente ya detecta un cambio de suite, y el relay además impide la suite de compatibilidad.
10. **El teléfono solo endurece.** El teléfono lee `GET /v1/policy` (validado con Zod) y usa `min(límite de la app, maxAutoLockMs)`. Un relay malicioso no puede alargar el bloqueo. Por privacidad, solo lo consulta si ya usa ese relay (navegadores de confianza, teléfonos vinculados o recuperación en línea).
11. **Códigos nuevos.** `DEVICE_PENDING_APPROVAL`, `POLICY_DENIED` y `PLAN_FEATURE_UNAVAILABLE` (HTTP 403), con texto es/en en el teléfono. En el WebSocket, una denegación envía `relay_error POLICY_DENIED` y cierra con el código 1008.

**Límites conocidos (Fase 7a).**
- Sin agrupación por persona: el límite de dispositivos del plan Gratis espera a las organizaciones (7b).
- Las funciones que viajan dentro del canal en vivo cifrado, como las llaves de acceso, no son limitables por el relay.
- La administración es por API; la consola con SSO es la 7c. La huella que devuelve la API (SHA-256 en base64url) aún no se muestra en las apps para compararla.

### 1.24. Organizaciones, Atestaciones de Dispositivo y Auditoría Encadenada (ADR-024)

**Contexto.** La Fase 7b pide equipos con roles y auditoría, y aplicar el límite de dispositivos por persona. El relay no conoce personas: cada dispositivo tiene un `accountId` aleatorio y el canal en vivo ni siquiera exige registro.

**Decisiones.**
1. **La persona es su teléfono.** Un miembro nace cuando un teléfono gasta un código de invitación de un solo uso. El relay guarda solo `SHA-256(código)`, y el código se genera con 128 bits del CSPRNG del servidor. El código también aprueba el dispositivo: con `RELAY_POLICY_DEVICE_APPROVAL=true`, la invitación es la aprobación del administrador.
2. **Sumar exige dos firmas.** La atestación (`org-attestation`) la firma un teléfono activo del miembro y nombra al dispositivo, al miembro y a la organización. La petición (`org-attach`) la firma el propio dispositivo e incluye la atestación entera. Sin la primera, nadie demuestra que el dispositivo es suyo. Sin la segunda, un miembro malicioso podría apropiarse del navegador de otra persona (para gastarle el cupo o hacer que lo den de baja).
3. **Entrega por el canal correcto.** A los navegadores, por el canal en vivo cifrado (`org_attestation`), que funciona aunque estén pendientes de aprobación (un pendiente no puede leer el buzón). A los teléfonos vinculados, por sobre sellado (`org_attachment`), que solo se acepta de un teléfono vinculado y dirigido a este teléfono.
4. **Unirse y sumarse sin token.** Son peticiones firmadas con ventana de ±5 minutos y no necesitan token del buzón, así un dispositivo pendiente puede usarlas. La atestación vale 14 días, lo mismo que un sobre del buzón.
5. **Plan y rol por Strategy.** `OrganizationService` implementa `PlanResolverPort` (`planFor`, `roleFor`). Los casos de uso del buzón no cambian: un dispositivo de una organización Gratis no puede usar la sincronía entre teléfonos aunque el relay sea `enterprise`. El lector no puede depositar `workspace_invite` ni `workspace_grant` (`ORG_PERMISSION_DENIED`).
6. **Límites por persona.** El plan Gratis admite 1 navegador + 1 teléfono por miembro (`PLAN_DEVICE_LIMITS`). La organización puede fijar además `maxDevicesPerMember` en cualquier plan. Superarlo responde `POLICY_DENIED` con `reason: member_device_limit`.
7. **Un actor, dos puertas.** Los mismos casos de uso atienden a un dispositivo (con su rol y **solo en su organización**) y al operador (con el token de administración). Las respuestas no distinguen «no existe» de «no es tuyo», para no permitir enumeración.
8. **Nunca sin dueño.** Ningún actor puede degradar, quitar ni hacer salir al último dueño.
9. **Quitar frente a salir.** Quitar da de baja en el relay todos los dispositivos del miembro (tokens, sobres pendientes). Salir solo los separa; con aprobación obligatoria vuelven a quedar pendientes, porque la organización era su aval.
10. **Auditoría encadenada.** Cada evento es `SHA-256` de un texto canónico que incluye el identificador de la organización y el hash anterior (génesis: 64 ceros), con índice único `(orgId, seq)`. En PostgreSQL, si dos escrituras compiten por el mismo número, se reintenta la transacción. Solo metadatos: ni IPs, ni nombres de espacios, ni contenido.
11. **Migración no destructiva** (`20261217000000_organizations`): solo crea `Organization`, `OrgMember`, `OrgDevice`, `OrgInvite` y `AuditEvent`, con sus índices y claves foráneas.
12. **Pruebas con base real.** Una sola batería (`support/organization-suite.ts`) corre con repositorios en memoria y, si existe `TEST_DATABASE_URL`, contra PostgreSQL. Con base real los archivos de prueba se ejecutan en serie: la limpieza de caducados del relay es global y cada suite simula su propio reloj.

**Límites conocidos (Fase 7b).**
- La cadena detecta alteraciones, pero no impide que alguien con acceso total a la base la reescriba entera. Desde la 7c, los puntos de control externos (consola y testigo del teléfono) delatan también esa reescritura (ADR-025).
- Sin organización no hay forma de agrupar dispositivos por persona: el límite del plan Gratis solo se aplica dentro de organizaciones.
- No hay eventos de uso firmados en el cliente (decisión del usuario: auditoría solo en el servidor).

### 1.25. Consola de Administración con SSO OIDC y Anclaje Externo de la Auditoría (ADR-025)

**Contexto.** La Fase 7c pide una consola web para administrar organizaciones con el inicio de sesión de la empresa, sin repartir el token del operador, y cerrar el límite de la 7b: la cadena de auditoría detectaba alteraciones sueltas, pero no una reescritura completa.

**Decisiones.**
1. **Aplicación aparte (`apps/console`), no dentro del sitio público.** El sitio es estático, sin cookies, con una CSP que admite scripts en línea y un service worker que guarda páginas. La consola necesita sesión, render por petición y una CSP estricta. Mezclarlas arriesgaba dejar páginas de administración en caché y obligaba a relajar el modelo «sin cookies» del sitio.
2. **La consola no es una PWA** (excepción consciente a la regla del proyecto). Los datos de administración deben estar siempre frescos y no quedar guardados en el dispositivo. Todas sus respuestas, salvo los recursos estáticos con hash, llevan `Cache-Control: no-store`.
3. **«Backend para el frontend» y el relay como autoridad.** El servidor de la consola hace el flujo OIDC con código + PKCE + `nonce` + `state` (`oauth4webapi@3.8.9`). Entrega el ID token al relay una sola vez. El relay lo verifica con `jose@6.3.1` contra las claves públicas del emisor y lo canjea por una sesión propia (token opaco de 256 bits, 1 hora; se guarda su SHA-256). La consola nunca guarda el token del operador, y su comprometimiento no da más poder que el de las personas que entren por ella.
4. **Enlace SSO por organización.** El operador fija emisor, `client_id`, claim de grupos y concesiones (correo verificado o grupo → `admin` o `auditor`). No se admite «todo el dominio de correo»: daría poder de administración a toda la empresa.
5. **Verificación estricta del ID token.** Solo algoritmos asimétricos (RS/PS/ES/EdDSA; nunca `none` ni HMAC). Emisor y audiencia exactos, con `azp` obligatorio si hay varias audiencias. `sub`, `iat` y `exp` obligatorios, antigüedad máxima de 5 minutos y 60 s de tolerancia de reloj. Se rechaza el mismo ID token dos veces (índice único sobre su SHA-256; la sesión cerrada se conserva hasta caducar para que el bloqueo siga vigente).
6. **Sin peticiones a destinos arbitrarios (SSRF).** El relay solo consulta emisores que el operador configuró, y `https` (o `http` solo hacia esta máquina). El descubrimiento no sigue redirecciones, tiene tiempo máximo y tamaño máximo, y debe declarar exactamente el mismo emisor. Las claves (`jwks_uri`) siguen la misma regla de URL y se guardan en caché con espera mínima entre descargas.
7. **Acceso recalculado en cada petición.** La sesión guarda emisor, sujeto, correo verificado y grupos. El rol en cada organización se calcula con la configuración vigente: quitar una concesión corta el acceso al momento.
8. **Tercer tipo de actor.** `OrganizationService` atiende a `console` con los límites de un administrador (`ORG_ASSIGNABLE_ROLES.admin`). El `auditor` es de solo lectura (`ORG_PERMISSION_DENIED` con `reason: read_only`). En la auditoría queda `{ type: "sso", ref }`: una referencia seudónima de 128 bits, sin correos. El texto canónico del hash coloca `ref` en el mismo hueco que el identificador de miembro, así los eventos anteriores conservan su hash.
9. **Cookies.** La de sesión solo contiene el token opaco: `HttpOnly`, `SameSite=Lax` y, con HTTPS, `Secure` + prefijo `__Host-`. Su duración nunca supera la de la sesión del relay. La de la transacción OIDC dura 10 minutos y está limitada a `/api/auth`.
10. **CSP con nonce por petición.** `script-src 'self' 'nonce-…' 'strict-dynamic'`; los estilos de MUI/Emotion llevan el mismo nonce (`AppRouterCacheProvider`). Solo se permiten atributos `style` (MUI posiciona menús con ellos y no ejecutan código). `Referrer-Policy: same-origin`: con `no-referrer`, los formularios propios llegarían con `Origin: null`. Cerrar sesión exige que el `Origin` sea el de la consola; las acciones de servidor de Next.js lo comprueban solas.
11. **Anclaje externo de la auditoría.** El algoritmo de la cadena pasa a `@tapkeypass/shared-crypto` y lo comparten relay, consola y teléfono. La consola verifica la cadena completa por su cuenta y entrega y comprueba **puntos de control** (`AuditCheckpointSchema`). El teléfono de dueños y administradores es **testigo**: comprueba de forma incremental desde el último eslabón visto y, si no enlaza, conserva el punto de control antiguo como prueba y avisa.
12. **MUI 9 con Tailwind.** MUI cubre los componentes complejos (tablas, diálogos, selectores nativos accesibles, avisos) y su tema usa los mismos tokens de la marca, en modo claro y oscuro con `prefers-color-scheme`. Sus estilos van en la capa CSS `mui`, declarada antes que las utilidades de Tailwind.
13. **Migración no destructiva** (`20261218000000_console_sso`): añade la columna opcional `AuditEvent.actorRef` y crea `OrgSsoConfig` y `ConsoleSession`.

**Límites conocidos (Fase 7c).**
- Un relay malicioso podría servir historias distintas a clientes distintos. Los puntos de control lo descubren al comparar, pero no hay un registro público de testigos.
- La consola no crea organizaciones ni cambia planes (sigue siendo del operador) y no nombra dueños ni administradores.
- Los proveedores que no marcan `email_verified` (algunos inquilinos de Entra ID) deben usar concesiones por grupo.

### 1.26. Licencia AGPL, Precios Configurables y Publicación Verificable (ADR-026)

**Contexto.** Para salir al público, el proyecto necesitaba cuatro cosas. Primero, una licencia que mantenga abierto el código que protege a cada persona, incluso cuando alguien lo ofrece como servicio. Segundo, precios y proveedor de pagos que se puedan cambiar sin tocar código. Tercero, una forma de que cualquiera compruebe que el paquete de la tienda sale de este repositorio. Cuarto, un canal formal para reportar fallos.

**Decisiones.**
1. **AGPL-3.0-or-later para todo el monorepo** (antes, MIT). La AGPL añade a la GPL la cláusula de red (§13): quien ofrezca una versión **modificada** como servicio en red (un relay, una consola) debe ofrecer su código a quienes la usan. Los nueve `package.json` declaran `"license": "AGPL-3.0-or-later"` y `LICENSE` es el texto oficial de la FSF.
2. **Oferta de código visible.** `PROJECT` (`shared-types/src/common/project.ts`) concentra licencia, URL del código, correo de seguridad y plazo de respuesta. El sitio, la consola, el popup de la extensión y la pantalla Sincronía muestran la licencia y el enlace; el relay lo informa en `/health`. Las versiones modificadas cambian el enlace con `NEXT_PUBLIC_SOURCE_URL`, `CONSOLE_SOURCE_URL` o `RELAY_SOURCE_URL` (solo `https`). **Cambio de requisito:** antes el sitio ocultaba el enlace si no se configuraba; ahora siempre lo muestra, con el repositorio oficial por defecto. La prueba `site-config.test.ts` se actualizó para reflejarlo.
3. **Acuerdo de contribución (CLA).** La App Store impone condiciones que la FSF considera incompatibles con la GPL. El CLA ([CLA.md](../CLA.md)) es una licencia, no una cesión de derechos: permite al titular distribuir también con condiciones de tienda y lo compromete a mantener el código bajo AGPL. Es un **borrador para revisión legal**.
4. **Precios como configuración, no como código.** `apps/web/config/pricing.json` se valida con `PricingConfigSchema` al compilar:
   - moneda ISO 4217;
   - proveedor `stripe` | `mercadopago` | `paddle` | `lemonsqueezy` | `null`;
   - cada plan de pago en modo `toBeAnnounced`, `contactSales` o `priced` (unión discriminada);
   - de 1 a 3 precios por plan sin periodos repetidos, importe positivo con 2 decimales como máximo, opción por puesto.
5. **Enlaces de pago alojados, sin webhooks.** Solo se aceptan enlaces `https`, sin credenciales en la URL, cuyo dominio (o subdominio) pertenezca al proveedor elegido (`PAYMENT_PROVIDER_DOMAINS`). Así un error de configuración no puede mandar a nadie a un sitio ajeno. El sitio sigue siendo estático y sin cookies; el operador asigna el plan después de cobrar, a una organización (`PUT /v1/admin/orgs/:orgId`) o a todo un relay dedicado (`RELAY_DEFAULT_PLAN`). Los webhooks quedan para cuando haya un servidor de facturación, porque exigirían guardar secretos y datos de clientes.
6. **SBOM sin dependencias nuevas.** `pnpm sbom` (integrado en pnpm 12) genera un CycloneDX por aplicación con solo las dependencias de producción. `tools/release/licenses.mjs` evalúa la expresión SPDX de cada componente (`OR`: basta una; `AND`: todas) contra una lista de licencias compatibles con la AGPL, y la publicación falla si alguna no lo es o no declara licencia. pnpm se ejecuta sin shell, con la ruta que entrega `npm_execpath`.
7. **ZIP reproducible propio.** Los empaquetadores habituales guardan fechas y permisos del sistema, así que dos paquetes del mismo código no coinciden. `stored-zip.mjs` escribe un ZIP sin compresión, con entradas en orden, fecha fija (1980-01-01), bandera UTF-8 y CRC32 propio. El CI empaqueta, recompila desde cero y exige el mismo SHA-256 (`--check`).
8. **Divulgación responsable.** [SECURITY.md](../SECURITY.md): contacto `ing.espinosareyes@gmail.com`, respuesta en 48–72 h, divulgación coordinada a 90 días, puerto seguro para la investigación de buena fe y agradecimiento público (sin recompensa económica por ahora). El sitio publica `/.well-known/security.txt` (RFC 9116) con `Expires` a 180 días del build: hay que recompilar el sitio al menos dos veces al año.

**Límites conocidos (Fase 8).**
- La reproducibilidad se comprueba con la versión de Node y el lockfile del CI; otra versión de Node podría generar otros bytes.
- Las tiendas vuelven a firmar los paquetes: lo verificable es el ZIP enviado, no el instalado.
- ~~No hay plan por persona~~: resuelto en ADR-027 (Plus individual).
- Sin auditoría externa todavía. Modelo de amenazas y alcance sugerido en [THREAT_MODEL.md](THREAT_MODEL.md).

### 1.27. Salida a Tiendas: Perfil de Tienda, Supresión, Plus Individual y Firma en el CI (ADR-027)

**Contexto.** Cuatro cosas impedían enviar la versión 1.0.0 a las tiendas. La extensión arrancaba contra un relay local y pedía permisos hacia `localhost`. Google Play exige borrar la cuenta desde la app y desde la web. Plus no se podía vender a una persona sola en un relay compartido. Y los paquetes no estaban firmados.

**Decisiones.**
1. **Perfil de tienda por variable de compilación.** `TKP_RELAY_URL` decide el perfil de la extensión (`build-profile.ts`). Sin ella se compila para desarrollo, exactamente como antes: la e2e y el sandbox no cambian. Con ella, la URL debe pasar `releaseRelayUrlProblem` (`wss://`, sin credenciales, sin consulta, sin `localhost`, `*.local`, loopback ni redes privadas) y el manifiesto pierde `host_permissions`. No hacen falta: el WebSocket no requiere permiso de sitio y las llamadas HTTPS al relay usan CORS. Las constantes llegan por `define` de Vite y solo las lee `src/common/build-flags.ts`. Las compilaciones posteriores al popup ya no recopian `public/`, porque pisaban el manifiesto ajustado.
2. **La misma regla en la app.** `app.config.ts` detiene la compilación `production` si `EXPO_PUBLIC_RELAY_URL` no la cumple. El cargador de Expo usa `require` y `shared-types` solo publica ESM, así que la regla está copiada y una prueba exige paridad URL por URL. `eas.json` pasa a `appVersionSource: remote`: con configuración dinámica, EAS no puede escribir el número de compilación en local.
3. **Supresión real, no baja lógica.** `DELETE /v1/devices/me` deja de marcar el dispositivo como revocado y lo **borra**: `MailboxService.eraseSelf` pide a `DeviceMembershipPort.forgetDevice` (implementado por `OrganizationService`) que lo separe de su organización, borra sobres y tokens y después la cuenta anónima, que arrastra en cascada el dispositivo. Si era el último teléfono de la persona, ésta sale de la organización **aunque fuera la única dueña**: el derecho de supresión no puede depender de otra persona. Es seguro reutilizar el identificador porque nadie confía en la identidad que dice el relay: los remitentes usan la que guardaron.
4. **Orquestación en el teléfono.** `relay-erasure.ts` (núcleo, sin React): primero el respaldo en línea (si falla, no se ha tocado nada), luego las revocaciones y desvinculaciones, luego `DELETE` en cada relay, y solo si todos confirman se olvida el estado local. Confirmación con diálogo y biometría.
5. **Plus individual sobre organizaciones.** Una persona en el relay ya es un miembro con su teléfono ancla y sus atestaciones de doble firma; crear un modelo paralelo de «cuenta de persona» duplicaría ese mecanismo auditado. `PLAN_MEMBER_LIMITS` limita Plus a 1 persona (invitaciones activas + miembros, al invitar y al unirse) y prohíbe bajar a Plus una organización con varias.
6. **Caducidad del plan.** `planExpiresAt` (columna opcional, migración aditiva): plan efectivo = contratado mientras no caduque; después, `RELAY_DEFAULT_PLAN`. Se aplica al buzón, a los límites de dispositivos y de personas.
7. **Respaldo con el plan del teléfono.** `PUT /v1/recovery` acepta un token opcional; si llega debe ser válido (un token falso da 401, no se ignora). El teléfono solo lo presenta si pertenece a una organización, para no registrarse en un relay solo por subir el respaldo.
8. **Firma sin claves que custodiar.** `release.yml` se dispara con la etiqueta `v*` y usa `actions/attest-build-provenance`: Sigstore emite un certificado de corta vida ligado a la identidad OIDC del flujo y la atestación queda en el registro público de transparencia. Se firman los ZIP, `SHA256SUMS` y los SBOM. Antes se comprueba que la etiqueta corresponde a la versión de todo el proyecto (`check-version.mjs`: once piezas, todas `1.0.0`; también `v1.0.0-rc.N`) y que el paquete es de tienda (`--release`).

**Límites conocidos.**
- Un dispositivo pendiente de aprobación no obtiene token y no puede borrarse solo; lo hace el operador.
- La auditoría de una organización conserva que el dispositivo salió (identificadores aleatorios, sin contenido).
- Una organización de equipo cuya única dueña se borra queda sin dueño hasta que el operador nombre otro.
- Renovar Plus es manual (sin webhooks).
- Las atestaciones gratuitas exigen repositorio público.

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
| `SignedKemPrekeySchema` | `packages/shared-types/src/protocol/mailbox.ts` | Clave de buzón publicada: suite, `prekeyId`, claves públicas ML-KEM-1024 y X25519, `issuedAt`, `expiresAt` y firma híbrida. |
| `SealedEnvelopeSchema` | `packages/shared-types/src/protocol/mailbox.ts` | Sobre sellado: `envelopeId`, remitente, destinatario, tipo, `prekeyId`, encapsulaciones, nonce, texto cifrado (≤ 256 KiB), `sentAt` y firma. |
| `TrustRevocationPayloadSchema` | `packages/shared-types/src/protocol/mailbox.ts` | Carga cifrada de una revocación (`revokedDeviceId`, `revokedAt`). |
| `ContactCardSchema` | `packages/shared-types/src/protocol/vault-sync.ts` | Tarjeta del QR: propósito, relay, `deviceId`, huella, código de un solo uso, caducidad y nombre. |
| `SignedWorkspaceRosterSchema` | `packages/shared-types/src/protocol/vault-sync.ts` | Registro de miembros con versión, época de clave, firmante (dueño) y miembros con rol. |
| `WorkspaceChangeSetSchema` | `packages/shared-types/src/protocol/vault-sync.ts` | Lote descifrado: elementos nuevos o cambiados, borrados y metadatos opcionales de UN espacio. |
| `MailboxPayloadSchema` | `packages/shared-types/src/protocol/vault-sync.ts` | Unión discriminada de los ocho contenidos de sobre; el tipo debe coincidir con el de la cabecera. |
| `SyncStateSchema` | `apps/mobile/src/core/sync-state.ts` | Estado local sellado: vinculados, registros, claves anteriores, lápidas, foto base e invitaciones. |
| `RecoveryBackupSchema` | `packages/shared-types/src/protocol/mailbox.ts` | Copia de recuperación: formato, idioma, parámetros Argon2id, salt, Clave Raíz envuelta y bóveda v2 sellada. |
| `PairingQrPayloadSchema` | `packages/shared-types/src/protocol/pairing.ts` | Contrato estricto del código QR efímero con TTL máximo de 120 s. |
| `PricingConfigSchema` | `packages/shared-types/src/core/pricing.ts` | Precios del sitio: moneda, proveedor de pagos y, por plan, `toBeAnnounced`, `contactSales` o `priced` con precios y enlaces de pago validados por dominio. |
| `OrganizationSchema` | `packages/shared-types/src/protocol/organization.ts` | Organización: `orgId`, nombre, plan, máximo de dispositivos por persona, fecha de alta y `planExpiresAt` (fin del periodo pagado o `null`; un relay anterior que no lo envía se lee como `null`). `PLAN_MEMBER_LIMITS` fija 1 persona para Plus. |
| `EncryptedFrameSchema` | `packages/shared-types/src/protocol/messages.ts` | Envoltorio cifrado opaco que atraviesa el relay. |
| `DecryptedChannelMessageSchema` | `packages/shared-types/src/protocol/messages.ts` | Unión discriminada de comandos internos (`ready_for_credential`, `credential_inject`, `injection_ack`, `ping`, etc.; la bóveda nunca viaja por este canal, ver ADR-004). |

---

## 3. Cobertura de Seguridad: OWASP Top 10 + MASVS + MV3

| Amenaza / Categoría | Mitigación Implementada en TapKeyPass |
| :--- | :--- |
| **A01 Broken Access Control** | Salas del relay limitadas a máximo 2 roles (`extension` y `mobile`). Un tercer cliente recibe `ROLE_ALREADY_OCCUPIED`. En el buzón, cada dispositivo solo lee y confirma sus propios elementos, y solo puede depositar como sí mismo. En los espacios compartidos, cada teléfono aplica los roles del registro firmado: un lector no puede escribir y nadie puede mover elementos ajenos entre espacios. Relay propio: aprobación de dispositivos, lista de redes y franja horaria (`POLICY_DENIED`), y API de administración con token cuyo SHA-256 se compara en tiempo constante. Organizaciones: cada acción se filtra por la organización del actor (sin IDOR), los roles se comprueban en el servidor y sumar un dispositivo exige la firma del teléfono del miembro y la del propio dispositivo. Consola: el rol de cada persona se recalcula en el relay en cada petición; el auditor es de solo lectura y nadie accede a una organización sin concesión (respuesta sin pistas). |
| **A02 Cryptographic Failures** | Sin algoritmos débiles ni cifrados caseros. Librerías `@noble/*` auditadas, PQ híbrido `ML-KEM-1024 + X25519` con agilidad y anti-downgrade, `XChaCha20-Poly1305`, `Argon2id`, comparación en tiempo constante y `zeroize()`. |
| **A03 Injection / XSS** | Validación Zod en cada entrada; esquemas `javascript:`/`data:`/`chrome:` bloqueados en `extractHostname`; Content Script jamás usa `innerHTML` con datos de usuario ni `eval()`. Los avisos y botones dentro de la página viven en shadow DOM cerrado y solo aceptan eventos reales (`isTrusted`): una página no puede «pulsar» Guardar ni leer su contenido. Llaves de acceso: el origen lo pone el navegador, el teléfono construye `clientDataJSON` y aplica la regla de WebAuthn al `rpId`. Sitio público: sin entradas de usuario; el JSON-LD se serializa con escape de `<`, `>`, `&`, U+2028 y U+2029. |
| **A04 Insecure Design** | Modelo de amenazas STRIDE aplicado: anti-replay (`±30 s` + caché `msgId`), pinning anti-MITM en QR y anti-phishing de doble capa (`eTLD+1`). Presentación entre teléfonos con huella en el QR y prueba HMAC de un código que nunca pasa por el relay. |
| **A05 Security Misconfiguration** | `@fastify/helmet` en relay, `perMessageDeflate: false` (anti-CRIME/BREACH), CSP estricta en Manifest V3 (`script-src 'self'; object-src 'none'`), permisos mínimos (`activeTab`, `storage`, `scripting`, `contextMenus`); los sitios con activación automática se piden uno a uno en tiempo de ejecución (`optional_host_permissions`). La versión de tienda no declara `host_permissions` y no compila contra un relay local o sin TLS (ADR-027). Sitio público: CSP con `default-src 'self'`, `object-src 'none'` y `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, HSTS, `Permissions-Policy` restrictiva, COOP `same-origin` y sin cabecera `X-Powered-By` (comprobado en la e2e). Relay: `trustProxy` limitado a `RELAY_TRUSTED_PROXIES` (antes aceptaba `X-Forwarded-For` de cualquiera) y políticas validadas con Zod que detienen el arranque si son inválidas. Consola: CSP con nonce por petición (sin scripts en línea), `Cache-Control: no-store`, `Referrer-Policy: same-origin`, sin service worker y configuración validada con Zod (relay en `http` solo hacia esta máquina o declarado a propósito). |
| **A06 Vulnerable Components** | Versiones exactas fijadas en todos los `package.json`, lockfile verificado con políticas de cadena de suministro `pnpm` y auditoría `pnpm audit --audit-level=high`. SBOM CycloneDX por aplicación en cada CI (`pnpm release:sbom`) con control de licencias compatibles con la AGPL, y paquetes de la extensión reproducibles con SHA-256 publicado (ADR-026). Cada versión se firma en el CI con una atestación de procedencia de Sigstore verificable con `gh attestation verify` (ADR-027). |
| **A07 Identification & Auth Failures** | Desbloqueo, envío, revelado y copia protegidos por biometría o PIN del sistema; un teléfono sin bloqueo de pantalla se rechaza (`DEVICE_NOT_SECURED`). Autenticación mutua de dispositivos con firmas híbridas ML-DSA-87 + Ed25519 y código de seguridad confirmado por el usuario. Buzón: reto de un solo uso firmado, token opaco de 15 min guardado como hash y respuesta idéntica para dispositivos desconocidos. Un dispositivo pendiente de aprobación recibe `DEVICE_PENDING_APPROVAL` solo después de verificar su firma. Consola: OIDC con PKCE, `state` y `nonce`; el relay verifica el ID token (solo algoritmos asimétricos, menos de 5 min, sin reutilización) y emite una sesión de 1 hora guardada como hash en una cookie `HttpOnly`/`SameSite=Lax` (`__Host-` con HTTPS); cierre de sesión con comprobación de origen. |
| **A08 Software & Data Integrity** | Etiqueta Poly1305/GCM sobre ciphertext + AAD + validación estricta de esquemas Zod antes y después del descifrado. En la bóveda v2, MAC del manifiesto (HMAC-SHA256) contra borrado o mezcla de piezas y migración verificada con reversión. Auditoría de organizaciones encadenada con SHA-256 y verificable (`/audit/verify`), y anclada fuera del relay: la consola la recalcula y compara con puntos de control, y el teléfono de los administradores actúa como testigo. |
| **A09 Logging & Monitoring Failures** | Logging estructurado Pino con redacción explícita de `authorization`, `cookie`, `ciphertextB64`, `password`, `username`, `authKeyB64`, `envelope`, `backup` y `token`. Registro de auditoría por organización (altas, roles, bajas, aprobaciones, configuración SSO y entradas a la consola) solo con metadatos, sin IPs ni contenido; las personas de la consola figuran con una referencia seudónima y los ID tokens se redactan en los logs (`*.idToken`). |
| **A10 SSRF** | El relay solo hace peticiones salientes a Expo Push (URL constante, opcional) y, desde la Fase 7c, a los emisores OIDC que el operador configuró: `https` (o `http` hacia esta máquina), sin seguir redirecciones, con tiempo y tamaño máximos. Un ID token de un emisor no configurado se rechaza sin contactar a nadie. La consola valida con Zod las URL del relay y del emisor y construye las rutas del relay solo con UUID validados. Favicons opcionales restringidos a `https://` y catálogo principal 100% SVG offline. La única petición saliente del móvil (consulta de filtraciones, opcional) va a una URL constante y solo lleva 5 caracteres de un hash. El relay solo llama a Expo Push, en una URL constante, si `RELAY_PUSH_ENABLED=true`. |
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
- **Pipeline CI/CD (`.github/workflows/ci.yml`):** ejecuta en cada PR/push `build`, `typecheck`, `lint`, `vitest`, empaquetado de la app móvil, `node --check`, `pnpm audit --audit-level=high`, pruebas E2E Playwright con la extensión MV3 real en Chromium y verificación de construcción Docker.

- **Metro (`apps/mobile/metro.config.cjs`):** el código importa con extensión `.js` (ESM) aunque la fuente sea `.ts`/`.tsx`, y Metro no lo resuelve por sí solo. La configuración prueba primero sin la extensión, solo en los imports relativos de la app. `bundle:check` genera los paquetes de Android e iOS en el CI, porque ni TypeScript ni Vitest detectan ese fallo.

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
