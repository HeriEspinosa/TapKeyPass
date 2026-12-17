# Afirmaciones verificables de TapKeyPass

**Autor:** Ing. Heri Espinosa
**Última actualización:** 17 de diciembre de 2026

Esta página reúne todo lo que TapKeyPass afirma en público sobre su seguridad. Para cada afirmación se indica qué significa con precisión, qué código la implementa, qué prueba automática la demuestra y cómo puedes comprobarla tú mismo.

La regla del proyecto es simple: **el sitio solo afirma lo que el código y las pruebas demuestran.**

## Cómo se mantiene honesta esta lista

- La fuente de las afirmaciones es `apps/web/src/core/claims.ts`. La página de Seguridad del sitio muestra las mismas rutas de evidencia.
- La prueba `apps/web/src/tests/claims.test.ts` falla si una ruta de evidencia deja de existir, si una afirmación no tiene ninguna prueba automática, o si **esta página** no documenta cada afirmación con todas sus rutas.
- Si demuestras que una afirmación es falsa, para nosotros eso es un fallo de seguridad: repórtalo como explica [SECURITY.md](../SECURITY.md).

## Lo que estas afirmaciones no dicen

- **TapKeyPass todavía no tiene una auditoría de seguridad externa.** Las pruebas demuestran que el código hace lo que dice; no sustituyen la revisión de un equipo independiente. El alcance sugerido para esa auditoría está en [THREAT_MODEL.md](THREAT_MODEL.md).
- Ninguna afirmación protege contra un teléfono desbloqueado en manos de un atacante, ni contra un sistema operativo o navegador ya comprometido. Los límites completos están en el modelo de amenazas.

## Cómo comprobarlas todas

Desde la raíz del repositorio:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm test        # pruebas unitarias y de integración de todos los paquetes
pnpm test:e2e    # navegador real con la extensión, el relay y el sitio
```

---

## `passwordsStayOnPhone` — La extensión no guarda contraseñas

**Qué significa.** La bóveda vive en el teléfono. La extensión solo recibe la credencial que apruebas en el teléfono, solo para la pestaña activa, la escribe en el formulario y no la guarda en ningún almacenamiento del navegador. El teléfono no tiene forma de enviar la bóveda completa a la extensión (ADR-004).

**Evidencia.**
- `apps/extension/src/infrastructure/sw/injection-controller.ts`
- `apps/extension/src/tests/dom-injection.test.ts`
- `e2e/extension-mv3.spec.ts`

**Comprobar.** `pnpm --filter @tapkeypass/extension test` y `pnpm test:e2e`.

## `hybridChannel` — Canal ML-KEM-1024 + X25519 que no se deja degradar

**Qué significa.** El canal entre el navegador y el teléfono combina un intercambio post-cuántico (ML-KEM-1024) con uno clásico (X25519): un atacante tendría que romper los dos. La suite de 1024 es la predeterminada. El identificador de la suite entra en el transcript y en la derivación de claves, así que una oferta rebajada a 768 se rechaza.

**Evidencia.**
- `packages/shared-crypto/src/core/hybrid-kem.ts`
- `packages/shared-crypto/src/tests/shared-crypto.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test`.

## `relayTamperDetected` — Un relay manipulado no pasa desapercibido

**Qué significa.** El relay solo reenvía bytes cifrados. Si altera un solo byte de una clave pública, de la oferta del handshake o de un mensaje, la sesión se rechaza: el código QR fija un compromiso sobre las claves y cada mensaje lleva una etiqueta de autenticación.

**Evidencia.**
- `packages/shared-crypto/src/protocol/session-engine.ts`
- `packages/shared-crypto/src/tests/shared-crypto.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test`.

## `deviceIdentity` — Las dos firmas son obligatorias

**Qué significa.** Cada dispositivo tiene una identidad que firma con ML-DSA-87 (post-cuántica) y con Ed25519 (clásica). Una firma solo es válida si **las dos** partes lo son.

**Evidencia.**
- `packages/shared-crypto/src/core/identity.ts`
- `packages/shared-crypto/src/tests/device-identity.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test`.

## `workspaceKeys` — Cada espacio, su clave

**Qué significa.** Cada espacio de la bóveda tiene su propia clave, envuelta con la Clave Raíz. Cada elemento se cifra con datos asociados que incluyen su identificador, su espacio y su versión. Un elemento trasladado a otro espacio, o con su versión alterada, no se descifra. Un manifiesto autenticado detecta piezas borradas o mezcladas.

**Evidencia.**
- `packages/shared-crypto/src/protocol/vault-v2-cipher.ts`
- `packages/shared-crypto/src/tests/vault-v2-cipher.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test`.

## `opaqueMailbox` — Buzón opaco y con caducidad

**Qué significa.** Lo que un dispositivo deja para otro viaja en un sobre sellado a la clave del destinatario y firmado por el remitente. El relay no puede leerlo ni falsificarlo, y lo borra al caducar.

**Evidencia.**
- `packages/shared-crypto/src/protocol/sealed-envelope.ts`
- `packages/shared-crypto/src/tests/mailbox-crypto.test.ts`
- `apps/relay-server/src/tests/mailbox-memory.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test` y `pnpm --filter @tapkeypass/relay-server test`.

## `phishingCheck` — Coincidencia estricta de dominio

**Qué significa.** Una credencial solo se ofrece en el dominio donde se guardó o en sus subdominios. Un dominio parecido, o uno que solo contiene el nombre del original (por ejemplo `banco.com.ejemplo.net`), no cuenta como el mismo sitio.

**Evidencia.**
- `packages/shared-types/src/common/domain.ts`
- `packages/shared-types/src/tests/shared-types.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-types test`.

## `passkeysVerified` — Llaves de acceso verificadas por un sitio real

**Qué significa.** Cuando el teléfono actúa como autenticador de llaves de acceso, una página de prueba que se comporta como un sitio web verifica con WebCrypto las firmas que produce. El teléfono aplica la regla de WebAuthn al `rpId`.

**Evidencia.**
- `packages/shared-crypto/src/protocol/webauthn-authenticator.ts`
- `packages/shared-crypto/src/tests/webauthn-authenticator.test.ts`
- `e2e/extension-mv3.spec.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test` y `pnpm test:e2e`.

## `breachPrivacy` — Consulta de filtraciones con k-anonimato

**Qué significa.** La consulta de contraseñas filtradas es opcional. Solo salen del teléfono los 5 primeros caracteres del hash SHA-1 de la contraseña, con relleno en la respuesta; la comparación se hace en el teléfono.

**Evidencia.**
- `packages/shared-crypto/src/core/password-range.ts`
- `apps/mobile/src/tests/vault-v2.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/mobile test`.

## `recoveryCode` — Recuperación con 24 palabras

**Qué significa.** El código de recuperación sigue el estándar BIP-39, en español o en inglés. De él se deriva con Argon2id la clave que protege el respaldo de recuperación; sin el código, el respaldo no se abre.

**Evidencia.**
- `packages/shared-crypto/src/protocol/recovery-kit.ts`
- `apps/mobile/src/tests/recovery.test.ts`

**Comprobar.** `pnpm --filter @tapkeypass/mobile test`.

## `noCookies` — Este sitio no usa cookies

**Qué significa.** El sitio público no crea cookies, ni siquiera para recordar el idioma: el idioma va en la dirección. Una prueba en un navegador real lo comprueba en cada página.

**Evidencia.**
- `apps/web/src/common/i18n/routing.ts`
- `e2e/web-site.spec.ts`

**Comprobar.** `pnpm test:e2e`.

## `accessibleBrand` — Contraste y accesibilidad AA

**Qué significa.** Los colores de la marca pasan una auditoría de contraste WCAG AA en modo claro y oscuro, y cada página del sitio pasa la auditoría automática de axe-core sin infracciones.

**Evidencia.**
- `packages/design-tokens/src/tests/design-tokens.test.ts`
- `e2e/web-site.spec.ts`

**Comprobar.** `pnpm --filter @tapkeypass/design-tokens test` y `pnpm test:e2e`.

## `auditChain` — Auditoría que delata cambios

**Qué significa.** Cada evento de una organización guarda el hash del anterior: alterar, borrar o reordenar uno rompe la cadena. La consola de administración y el teléfono de los administradores recalculan la cadena por su cuenta y la comparan con puntos de control guardados fuera del relay, así una historia reescrita completa también se nota.

**Evidencia.**
- `apps/relay-server/src/core/organization/audit-chain.ts`
- `apps/relay-server/src/tests/organizations.test.ts`
- `apps/relay-server/src/tests/support/organization-suite.ts`
- `packages/shared-crypto/src/protocol/audit-chain.ts`
- `packages/shared-crypto/src/tests/audit-chain.test.ts`
- `apps/console/src/core/audit-report.ts`
- `apps/mobile/src/core/audit-witness.ts`

**Comprobar.** `pnpm --filter @tapkeypass/shared-crypto test`, `pnpm --filter @tapkeypass/relay-server test` y `pnpm --filter @tapkeypass/console test`.

---

**Ing. Heri Espinosa**
