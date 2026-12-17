# Modelo de amenazas de TapKeyPass (STRIDE)

**Autor:** Ing. Heri Espinosa
**Última actualización:** 17 de diciembre de 2026
**Versión del producto:** 1.0.x

Este documento describe qué protege TapKeyPass, de quién lo protege, cómo lo hace y **qué no protege**. Está pensado para tres públicos: quien evalúa si confiar en TapKeyPass, quien investiga fallos de seguridad ([SECURITY.md](../SECURITY.md)) y el equipo que haga la auditoría externa (sección 7).

Cada componente se analiza con **STRIDE**:

| Letra | Amenaza | Propiedad que se protege |
| :--- | :--- | :--- |
| **S** | Suplantación (*Spoofing*) | Autenticidad |
| **T** | Manipulación (*Tampering*) | Integridad |
| **R** | Repudio (*Repudiation*) | No repudio, trazabilidad |
| **I** | Divulgación de información (*Information disclosure*) | Confidencialidad |
| **D** | Denegación de servicio (*Denial of service*) | Disponibilidad |
| **E** | Elevación de privilegios (*Elevation of privilege*) | Autorización |

Los detalles de cada mecanismo están en las decisiones de arquitectura (ADR) de [TECHNICAL.md](TECHNICAL.md). Aquí solo se citan.

---

## 1. Qué se protege (activos)

| Activo | Dónde vive | Gravedad si se filtra |
| :--- | :--- | :--- |
| Contraseñas, notas seguras, secretos de API | Bóveda v2 en el teléfono, cifrada | Crítica |
| Semillas TOTP y claves privadas de llaves de acceso | Dentro de la bóveda | Crítica |
| Clave Raíz y Claves de Espacio | Keychain/Keystore del teléfono; las de espacio, envueltas con la Raíz | Crítica |
| Código de recuperación de 24 palabras | Solo en papel, en manos de la persona usuaria | Crítica |
| Semillas de identidad de cada dispositivo | Keychain/Keystore (teléfono); cifradas con una clave no extraíble (extensión) | Alta: permiten suplantar al dispositivo |
| Integridad del historial de auditoría de una organización | Relay, con puntos de control fuera del relay | Alta para organizaciones |
| Token de administración del relay y sesiones de la consola | Variable de entorno (solo su hash en memoria); cookie `HttpOnly` | Alta |
| Metadatos: qué dispositivos hablan entre sí, cuándo, desde qué IP | Visibles para el relay | Media |

## 2. Quién ataca (adversarios)

| Código | Adversario | Capacidades supuestas |
| :--- | :--- | :--- |
| **A1** | Atacante de red | Lee, altera, retiene y reinyecta todo el tráfico entre dispositivos y relay. |
| **A2** | Relay malicioso o comprometido | Controla por completo el servidor relay, su base de datos y sus respuestas. |
| **A3** | Sitio web malicioso | Controla una página abierta en el navegador: phishing, dominios parecidos, scripts en la página donde se escribe la credencial. |
| **A4** | Ladrón con el teléfono bloqueado | Tiene el teléfono físico, pero no la biometría ni el PIN. |
| **A5** | Organización hostil por dentro | Un miembro o administrador que intenta ir más allá de su rol. |
| **A6** | Proveedor de identidad (IdP) comprometido | Emite ID tokens válidos para la consola. |
| **A7** | Cadena de suministro | Publica una dependencia maliciosa o altera un paquete publicado. |
| **A8** | Adversario cuántico futuro | Guarda hoy el tráfico cifrado para descifrarlo cuando exista un computador cuántico capaz («guardar ahora, descifrar después»). |

## 3. Fronteras de confianza

```
 ┌──────────── Teléfono (confiable) ────────────┐        ┌────── Navegador ──────┐
 │ Bóveda v2 · Clave Raíz · identidad híbrida   │        │ Extensión (SW, popup) │
 │ biometría / PIN del sistema                  │        │ ── frontera ──        │
 └──────────────┬───────────────────────────────┘        │ Página web (hostil)   │
                │ canal ML-KEM-1024 + X25519               └───────────┬───────────┘
                │ y sobres sellados                                    │
                ▼                                                      ▼
        ┌──────────────── Relay (NO confiable para confidencialidad) ────────────────┐
        │ reenvío WebSocket · buzón · dispositivos · organizaciones · auditoría      │
        └───────────────┬──────────────────────────────────────┬────────────────────┘
                        │ sesión opaca                          │ salidas fijas
                ┌───────▼────────┐  OIDC   ┌───────────┐   ┌─────▼──────────────────┐
                │ Consola (BFF)  │◄───────►│ IdP de la │   │ Expo Push (opcional)   │
                └────────────────┘         │ empresa   │   └────────────────────────┘
                                           └───────────┘
```

**Principio central:** el relay es confiable solo para **entregar** mensajes, nunca para **leerlos** ni para **decidir** a quién se confía. Un relay malicioso (A2) puede negar el servicio, pero no puede leer credenciales ni suplantar a un dispositivo sin que se note.

---

## 4. Análisis STRIDE por componente

### 4.1. Aplicación móvil (la bóveda)

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | Un navegador desconocido se hace pasar por uno de confianza. | Identidad híbrida ML-DSA-87 + Ed25519 con ambas firmas obligatorias; código de seguridad confirmado en el teléfono (ADR-006). | Bajo, si la persona compara de verdad el código la primera vez. |
| **T** | Alterar la bóveda en disco (borrar, mover o mezclar elementos). | AEAD por elemento con AAD `itemId\|workspaceId\|revision` y MAC del manifiesto (ADR-008). | Bajo. |
| **R** | Negar haber enviado una credencial. | Cada envío exige biometría o PIN en el teléfono. | Sin registro local de envíos (decisión de privacidad). |
| **I** | A4 lee la bóveda de un teléfono bloqueado. | Clave Raíz en Keychain/Keystore `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; teléfonos sin bloqueo de pantalla se rechazan (`DEVICE_NOT_SECURED`). | Depende de la seguridad del hardware del teléfono. |
| **I** | Capturas de pantalla, vista de apps recientes, portapapeles. | Bloqueo de capturas, protección del selector de apps y borrado del portapapeles a los 30 s (ADR-007). | Otra app con acceso al portapapeles puede leerlo durante esos 30 s. |
| **I** | La consulta de filtraciones revela la contraseña. | Opcional; solo salen 5 caracteres del SHA-1, con relleno (ADR-009). | El servicio de filtraciones ve la IP y el momento. |
| **D** | Perder el teléfono es perder la bóveda. | Kit de recuperación de 24 palabras y respaldos `.tkpv` (ADR-013). | Sin el código ni un respaldo, la bóveda no se recupera (por diseño). |
| **E** | Un miembro de solo lectura escribe en un espacio compartido. | Cada teléfono aplica los roles del registro firmado por el dueño (ADR-016). | Bajo. |

### 4.2. Extensión del navegador

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | A3 usa un dominio parecido para recibir una credencial. | Coincidencia estricta de dominio en el teléfono (`evaluateDomainMatch`). Un parecido no cuenta como el mismo sitio. | Si el sitio legítimo es vulnerable a XSS, la página atacada es la legítima. |
| **S** | Una página «pulsa» Guardar o Rellenar por la persona. | Controles en shadow DOM cerrado que solo aceptan eventos reales (`isTrusted`) (ADR-019). | Bajo. |
| **T** | A3 modifica el formulario después de rellenarlo para enviarlo a otro lugar. | La credencial solo va a la pestaña activa y al dominio comprobado. | Un script de la propia página legítima puede leer lo que se escribe en ella (limitación de cualquier autocompletado). |
| **I** | La extensión guarda contraseñas y otra extensión o malware las lee. | La extensión **no guarda** credenciales (ADR-004); la semilla de identidad se cifra con una `CryptoKey` AES-GCM no extraíble. | Malware con privilegios en el equipo queda fuera del alcance. |
| **I** | Llaves de acceso: firmar para un origen equivocado. | El teléfono construye `clientDataJSON` y aplica la regla de WebAuthn al `rpId`; nunca firma un hash que llega de fuera (ADR-021). | El interceptor en la página es opcional y una página podría detectar que está activo. |
| **D** | Una página bloquea el rellenado. | Se puede copiar desde el teléfono. | Aceptado. |
| **E** | La extensión obtiene acceso a todos los sitios. | Permisos mínimos; la activación automática se pide sitio por sitio (`optional_host_permissions`). CSP de MV3 `script-src 'self'`. | Bajo. |

### 4.3. Canal entre navegador y teléfono

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | A1 o A2 se interponen en el emparejamiento (intermediario). | El QR fija un compromiso sobre las claves; la identidad se confirma con el código de seguridad (ADR-002, ADR-006). | La primera vez depende de escanear el QR correcto. |
| **T** | A2 altera bytes, rebaja la suite o reinyecta mensajes. | AEAD en cada trama; la suite entra en el transcript y en HKDF (anti-degradación); ventana de ±30 s y caché de `msgId` contra repetición (ADR-003). | Bajo. |
| **I** | A8 guarda el tráfico para descifrarlo en el futuro. | Intercambio híbrido ML-KEM-1024 + X25519: hay que romper los dos. Secreto hacia adelante: cada sesión usa claves efímeras nuevas. | Depende de que ML-KEM siga siendo seguro. |
| **D** | A2 corta o retrasa el canal. | Reintentos con espera exponencial. | **Aceptado:** un relay hostil siempre puede negar el servicio. |

### 4.4. Relay: buzón, dispositivos y recuperación

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | Alguien deposita un sobre en nombre de otro dispositivo. | Autenticación por reto firmado; el remitente del sobre debe ser el dueño del token; el destinatario verifica la firma híbrida contra la identidad **de confianza** (ADR-011, ADR-012). | Bajo. |
| **T** | A2 altera un sobre o una clave KEM publicada. | Las claves KEM van firmadas; los sobres van firmados por el remitente y autenticados (ADR-011). | Bajo. |
| **R** | Un dispositivo niega haber enviado un sobre. | Firma híbrida del remitente sobre cabecera y contenido. | Bajo. |
| **I** | A2 lee el buzón o la copia de recuperación. | Sobres sellados al destinatario; copia de recuperación cifrada con una clave derivada con Argon2id del código de 24 palabras (ADR-013). | **Metadatos visibles:** quién envía a quién, cuándo, tamaños e IP. |
| **I** | Enumerar qué dispositivos o copias existen. | Retos y respuestas idénticas para desconocidos; mismo 404 para código erróneo y copia inexistente. | Bajo. |
| **D** | Llenar el buzón o el disco. | Máximo 200 pendientes por destinatario, caducidad a 14 días, límites de tamaño y limitación de tasa HTTP y WS. | Un relay público puede sufrir ataques volumétricos (se mitigan fuera de la aplicación). |
| **E** | IDOR: leer o confirmar elementos de otro dispositivo. | Cada dispositivo solo ve y confirma los suyos; la misma batería de pruebas corre en memoria y en PostgreSQL. | Bajo. |
| **D** | Borrar el registro de otro dispositivo, o que la supresión deje datos. | `DELETE /v1/devices/me` solo actúa sobre el dueño del token; borra sobres, tokens, el dispositivo y su cuenta anónima, y lo separa de su organización (ADR-027). | El identificador borrado podría registrarse de nuevo, pero nadie confía en la identidad que dice el relay: los remitentes usan la que guardaron. La auditoría de la organización conserva la salida (sin contenido). |
| **E** | Subir el respaldo con un plan que no corresponde. | El token del teléfono es opcional; si llega, debe ser válido (un token falso da 401) y el plan es el de ese teléfono, con su caducidad (ADR-027). | Bajo. |

### 4.5. Relay: organizaciones, políticas y administración

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | Sumar un dispositivo a la organización sin permiso del miembro. | Atestación con doble firma: la del teléfono del miembro y la del propio dispositivo (ADR-024). | Bajo. |
| **T** | A2 reescribe el historial de auditoría. | Cadena de hashes SHA-256; la consola y el teléfono de los administradores la recalculan y la comparan con puntos de control guardados fuera del relay (ADR-025). | Un relay podría mostrar historias distintas a personas distintas. No hay un registro público de testigos. |
| **R** | Un administrador niega un cambio de roles. | Cada acción queda en la cadena de auditoría; la consola figura con una referencia seudónima. | La referencia es seudónima a propósito (privacidad). |
| **E** | A5 sube su propio rol o actúa en otra organización. | Roles comprobados en el servidor; cada acción se filtra por la organización del actor; un rol no puede asignar uno superior al suyo. | Bajo. |
| **E** | Robo del token de administración del relay. | Solo se guarda su SHA-256 y se compara en tiempo constante. `trustProxy` limitado a proxies declarados. | Quien opera el relay es responsable de guardar el token. |
| **E** | Compartir una compra de Plus entre varias personas. | `PLAN_MEMBER_LIMITS`: Plus admite una persona (invitaciones vigentes + miembros), al invitar, al unirse y al cambiar de plan (ADR-027). | La misma persona puede sumar varios dispositivos (es lo que paga). |

### 4.6. Consola de administración (SSO)

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **S** | Reutilizar o falsificar un ID token. | Código + PKCE + `nonce` + `state`; el relay verifica el token (solo algoritmos asimétricos, menos de 5 min, emisor y audiencia exactos) y bloquea su reutilización (ADR-025). | **A6:** un IdP comprometido puede emitir tokens válidos. Mitigación: concesiones por persona o grupo, nunca por dominio entero. |
| **T** | CSRF sobre acciones de la consola. | Comprobación de `Origin`; cookies `SameSite=Lax`, `HttpOnly` y `__Host-` con HTTPS. | Bajo. |
| **I** | Páginas de administración en caché o filtradas por `Referer`. | `Cache-Control: no-store`, sin service worker, `Referrer-Policy: same-origin`. | Bajo. |
| **E** | XSS en la consola. | CSP con nonce por petición y `strict-dynamic`; sin scripts en línea. | Bajo. |
| **I/E** | SSRF a través del descubrimiento OIDC. | Solo emisores configurados por el operador, `https`, sin redirecciones, con tiempo y tamaño máximos. | Bajo. |

### 4.7. Sitio público

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **T** | Insertar contenido o scripts. | Sitio estático, sin entradas de usuario, CSP `default-src 'self'`, `frame-ancestors 'none'`. | Bajo. |
| **I** | Rastrear a quien visita. | Sin cookies (lo comprueba una prueba en navegador real); sin analítica de terceros. | El proveedor de alojamiento ve los accesos. |
| **S** | Afirmaciones falsas de seguridad. | Cada afirmación apunta a código y pruebas que el build comprueba ([CLAIMS.md](CLAIMS.md)). | Las pruebas no reemplazan una auditoría externa. |

### 4.8. Cadena de suministro y publicación

| | Amenaza | Mitigación | Riesgo residual |
| :--- | :--- | :--- | :--- |
| **T** | A7 publica una dependencia maliciosa. | Versiones exactas, lockfile congelado, políticas de cadena de suministro de pnpm, `pnpm audit` sin altas ni críticas, SBOM CycloneDX por aplicación (ADR-026). | Una dependencia legítima comprometida antes de que se detecte. |
| **T** | Un paquete publicado de la extensión no coincide con el código. | Empaquetado reproducible: el CI compila dos veces y exige el mismo SHA-256; los SHA-256 se publican con cada versión (ADR-026). | Las tiendas firman y pueden transformar el paquete; la verificación compara contra el paquete enviado, no contra el instalado. |
| **S** | Alguien publica un ZIP como si fuera una versión oficial. | Atestación de procedencia de Sigstore en el flujo `release.yml`: liga cada ZIP, `SHA256SUMS` y SBOM a este repositorio, este flujo y este commit; se comprueba con `gh attestation verify` (ADR-027). | Quien controle la cuenta de GitHub del proyecto puede publicar versiones firmadas: protegerla con llave física y 2FA. |
| **T** | Publicar en tiendas una versión de desarrollo (relay local, permisos hacia `localhost`). | `TKP_RELAY_URL` y `EXPO_PUBLIC_RELAY_URL` se validan al compilar; `release:extension --release` rechaza un manifiesto de desarrollo; la etiqueta debe coincidir con la versión de todo el proyecto (ADR-027). | Bajo. |
| **E** | Una licencia incompatible obliga a retirar el producto. | `pnpm release:sbom` falla si una dependencia de producción no es compatible con la AGPL. | Bajo. |

---

## 5. Lo que TapKeyPass **no** protege

- **Un teléfono desbloqueado en manos de otra persona.** Si alguien tiene el teléfono abierto y puede pasar la biometría o conoce el PIN, actúa como la persona usuaria.
- **Un sistema operativo o navegador comprometido** con privilegios de administrador, o una extensión maliciosa con acceso a todos los sitios: puede leer lo que se escribe en la página.
- **La disponibilidad frente a un relay hostil.** Puede negar el servicio, retrasar mensajes o perder sobres. Nunca puede leerlos ni falsificarlos.
- **Los metadatos frente al relay**: quién habla con quién, cuándo, cuánto y desde qué IP.
- **Los avisos push**: Apple y Google ven que se envió un aviso, aunque no lleva contenido.
- **Una historia de auditoría servida de forma distinta a distintas personas**, mientras nadie compare puntos de control.
- **La pérdida simultánea del teléfono, del código de recuperación y de los respaldos.** No hay puerta trasera, por diseño.

## 6. Riesgos aceptados del proyecto

- **No hay auditoría externa todavía.** Es la prioridad para antes de un lanzamiento amplio.
- **Proyecto con una sola persona mantenedora.** La divulgación coordinada y los tiempos de respuesta de [SECURITY.md](../SECURITY.md) se ajustan a esa realidad.
- **Primitivas post-cuánticas jóvenes.** ML-KEM y ML-DSA son estándares del NIST (FIPS 203 y 204), pero tienen menos años de análisis que X25519 y Ed25519. Por eso todo es **híbrido**: si una de las dos familias cae, la otra sigue protegiendo.

---

## 7. Alcance sugerido para la auditoría externa

Ordenado por prioridad. Cada bloque indica qué revisar y qué entregar.

| Prioridad | Bloque | Qué revisar | Tipo de revisión |
| :--- | :--- | :--- | :--- |
| 1 | Protocolo criptográfico (`packages/shared-crypto`) | Handshake híbrido y anti-degradación, motor de sesión, identidad híbrida, sobre sellado, cifrado de la bóveda v2, kit de recuperación, autenticador WebAuthn, cadena de auditoría. | Revisión criptográfica de diseño y de código |
| 2 | Extensión (`apps/extension`) | Inyección y coincidencia de dominios, shadow DOM cerrado, interceptor de llaves de acceso en la página, custodia de la semilla, permisos y CSP. | Pruebas de penetración y revisión de código |
| 3 | Relay (`apps/relay-server`) | Autenticación por reto, autorización del buzón y de organizaciones (IDOR), verificación de ID tokens, SSRF, API de administración, limitación de tasa. | Pruebas de penetración de API y revisión de código |
| 4 | Aplicación móvil (`apps/mobile`) | Almacenamiento según OWASP MASVS, autenticación local, migración de la bóveda, recuperación, testigo de auditoría. | Pruebas según MASVS en Android e iOS |
| 5 | Consola (`apps/console`) | Flujo OIDC, cookies, CSRF, CSP, control de acceso por rol. | Pruebas de penetración web |
| 6 | Cadena de suministro | SBOM, reproducibilidad del paquete, CI, firma con atestaciones (`release.yml`). | Revisión de proceso |

**Entregables esperados:** informe con hallazgos clasificados por gravedad, reproducciones, recomendaciones y una **nueva prueba** después de las correcciones. El resumen del informe se publicaría en el sitio y en [CLAIMS.md](CLAIMS.md).

**Ing. Heri Espinosa**
