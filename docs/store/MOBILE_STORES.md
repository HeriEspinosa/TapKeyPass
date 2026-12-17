# Fichas de la app móvil: Google Play y App Store

**Autor:** Ing. Heri Espinosa
**Fecha:** 17 de diciembre de 2026
**Estado:** borrador para revisar antes de enviar

Este documento prepara las fichas de la app TapKeyPass para Google Play y la App Store. Los permisos salen de la configuración real (`apps/mobile/app.config.ts`). Las respuestas sobre privacidad son **recomendaciones** que debe confirmar quien revise la política de privacidad: las tiendas castigan cualquier diferencia entre la ficha, la política y lo que hace la app.

---

## 0. Antes de enviar

**Resuelto en el código:**

- **Relay de producción.** El perfil `production` de `apps/mobile/eas.json` fija `EXPO_PUBLIC_RELAY_URL`. Si falta, o no es `wss://` con un dominio público, `app.config.ts` detiene la compilación: una app de tienda nunca apunta a `localhost`.
- **Borrado de la cuenta y sus datos** desde la app (Sincronía → «Tus datos en el relay» → «Borrar mis datos del relay») y desde la web (`<URL del sitio>/es/legal/deletion` y `/en/legal/deletion`). Ver la sección 3.
- **Versión 1.0.0 en todo el proyecto.** `pnpm release:version` lo comprueba en el CI. El número de compilación (`versionCode` de Android y `buildNumber` de iOS) lo lleva EAS (`appVersionSource: remote`) y sube solo en cada compilación de producción.

**Pendiente de tu parte:**

1. **Confirmar el dominio del relay** de `eas.json` (`wss://relay.tapkeypass.dev/ws` en producción y `wss://relay-staging.tapkeypass.dev/ws` en pruebas) o cambiarlo por el tuyo. Debe coincidir con la variable `TKP_RELAY_URL` de la extensión.
2. **Política de privacidad publicada** en `<URL del sitio>/es/legal/privacy` y `/en/legal/privacy`.
3. **Licencia AGPL y tiendas.** La App Store impone condiciones de uso que la Free Software Foundation considera incompatibles con la GPL. Por eso el proyecto pide el acuerdo de contribución ([CLA.md](../../CLA.md)): permite que el titular publique la app en la tienda. Antes de aceptar contribuciones externas, el CLA tiene que estar revisado por un abogado.
4. **Cuentas de desarrollador** de Google Play y de Apple (ver el informe de la Fase 8).
5. **`ascAppId`** de `eas.json` (`submit.production.ios`): reemplazar `REPLACE_WITH_APP_STORE_CONNECT_APP_ID` por el identificador de la app cuando la crees en App Store Connect.
6. **Compilación con EAS** (`eas build --profile production`), como explica el [README](../../README.md).

---

## 1. Textos de la ficha

| Campo | Límite | Español | English |
| :--- | :--- | :--- | :--- |
| Nombre de la app | 30 | TapKeyPass | TapKeyPass |
| Subtítulo (App Store) | 30 | Tu teléfono es la llave | Your phone is the key |
| Descripción corta (Play) | 80 | Contraseñas en tu teléfono; se usan en el navegador con un toque. | Passwords on your phone, used in your browser with one tap. |
| Texto promocional (App Store) | 170 | Guarda tus accesos en el teléfono y apruébalos con un toque cuando el navegador los pide. Cifrado post-cuántico híbrido y código abierto. | Keep your sign-ins on your phone and approve them with a tap when your browser asks. Hybrid post-quantum encryption, open source. |
| Palabras clave (App Store) | 100 | contraseñas,2fa,totp,passkeys,llaves de acceso,bóveda,seguridad,cifrado | passwords,2fa,totp,passkeys,vault,security,encryption,authenticator |

### Descripción completa — español

```
TapKeyPass guarda tus contraseñas en tu teléfono y te deja usarlas en el navegador de tu computadora con un toque.

TU TELÉFONO ES LA LLAVE
• Tu bóveda vive cifrada en el teléfono, protegida por tu huella, tu cara o el PIN del sistema.
• Cuando un sitio te pide entrar, apruebas desde el teléfono y la extensión del navegador escribe la credencial. La extensión no guarda ninguna contraseña.

ORGANIZA Y CUIDA TUS ACCESOS
• Espacios separados (personal, clientes, equipo), cada uno con su propia clave.
• Accesos, notas seguras y secretos de API.
• Códigos 2FA (TOTP) integrados.
• Salud de la bóveda: contraseñas débiles, repetidas o antiguas. La consulta de filtraciones es opcional y solo envía 5 caracteres de un hash.

ENTRE DISPOSITIVOS, SIN NUBE QUE LEA TUS DATOS
• Buzón cifrado de extremo a extremo para vincular otro teléfono o compartir un espacio.
• Kit de recuperación con 24 palabras, en español o inglés.
• Llaves de acceso (passkeys) con el teléfono como autenticador.

SEGURIDAD QUE SE PUEDE COMPROBAR
• Cifrado híbrido post-cuántico ML-KEM-1024 + X25519.
• Firmas de dispositivo ML-DSA-87 + Ed25519, las dos obligatorias.
• Bloqueo de capturas de pantalla y borrado automático del portapapeles.
• Código abierto bajo AGPL-3.0, con cada afirmación de seguridad ligada a una prueba automática.

Sin publicidad. Sin analítica de terceros.
```

### Descripción completa — English

```
TapKeyPass keeps your passwords on your phone and lets you use them in your computer's browser with a tap.

YOUR PHONE IS THE KEY
• Your vault lives encrypted on your phone, protected by your fingerprint, face or device PIN.
• When a site asks you to sign in, approve from your phone and the browser extension types the credential. The extension stores no passwords.

ORGANIZE AND LOOK AFTER YOUR SIGN-INS
• Separate workspaces (personal, clients, team), each with its own key.
• Logins, secure notes and API secrets.
• Built-in 2FA codes (TOTP).
• Vault health: weak, reused or old passwords. The breach check is optional and only sends 5 characters of a hash.

ACROSS DEVICES, WITH NO CLOUD THAT CAN READ YOUR DATA
• End-to-end encrypted mailbox to link another phone or share a workspace.
• 24-word recovery kit, in English or Spanish.
• Passkeys with your phone as the authenticator.

SECURITY YOU CAN VERIFY
• Hybrid post-quantum encryption ML-KEM-1024 + X25519.
• Device signatures ML-DSA-87 + Ed25519, both required.
• Screenshot blocking and automatic clipboard clearing.
• Open source under AGPL-3.0, with every security claim tied to an automated test.

No ads. No third-party analytics.
```

### Categoría

- Google Play: **Herramientas** (*Tools*).
- App Store: **Utilidades** (*Utilities*); secundaria: **Productividad**.

---

## 2. Permisos y su justificación

| Permiso | Plataforma | Uso |
| :--- | :--- | :--- |
| Cámara (`CAMERA`, `NSCameraUsageDescription`) | Android, iOS | Solo para escanear el código QR de vinculación con la extensión o con otro teléfono. |
| Biometría (`USE_BIOMETRIC`, `USE_FINGERPRINT`, `NSFaceIDUsageDescription`) | Android, iOS | Desbloquear la bóveda y autorizar cada envío, revelado o copia de una contraseña. |
| Notificaciones (`POST_NOTIFICATIONS`) | Android 13+, iOS | Avisos **sin contenido** de que hay una solicitud cifrada pendiente. Se activan en la pantalla Sincronía; sin activarlos, la app funciona igual. |

`USE_FINGERPRINT` está obsoleto desde Android 9; se mantiene por compatibilidad con equipos antiguos y la tienda lo acepta junto a `USE_BIOMETRIC`.

---

## 3. Google Play — Seguridad de los datos (*Data safety*)

**Principio:** lo que sale del teléfono hacia el relay va **cifrado de extremo a extremo**: ni el relay ni el desarrollador pueden leerlo. Según la guía de Google Play, los datos enviados con cifrado de extremo a extremo que nadie más que el remitente y el destinatario puede leer no cuentan como «recogidos». **Confirma esta excepción en la ayuda vigente de Play Console antes de enviar.**

| Tipo de dato | ¿Se recoge? | ¿Se comparte? | Propósito | ¿Opcional? |
| :--- | :--- | :--- | :--- | :--- |
| Contraseñas, notas, secretos, códigos 2FA, llaves de acceso | No (se quedan en el teléfono o viajan cifrados de extremo a extremo) | No | — | — |
| Copia de recuperación | No (cifrada con una clave que solo sale del código de 24 palabras) | No | — | Sí |
| ID del dispositivo u otros ID (identidad pública del dispositivo, token de avisos) | **Sí** | No (Expo actúa como proveedor de servicio) | Funcionalidad de la app | El token de avisos sí es opcional |
| Prefijo de hash para la consulta de filtraciones | No (5 caracteres de un hash, no identifican a la persona) | — | — | Sí |
| Ubicación, contactos, fotos, historial, analítica | No | No | — | — |

- **¿Los datos se cifran en tránsito?** Sí.
- **¿Se puede pedir que se borren?** Sí:
  - **Desde la app:** Sincronía → «Tus datos en el relay» → «Borrar mis datos del relay» (con confirmación biométrica). Borra el respaldo en línea, desvincula navegadores y teléfonos, separa el teléfono de su organización y pide al relay (`DELETE /v1/devices/me`) que borre el registro del teléfono, su cuenta anónima, sus sobres y sus tokens. Es inmediato.
  - **Desde la web** (campo «URL de eliminación de cuenta» de Play Console): `<URL del sitio>/es/legal/deletion`. Explica los pasos y qué hacer sin el teléfono.
  - **Qué se conserva:** el registro de auditoría de una organización guarda que el dispositivo salió (identificadores aleatorios, sin contenido), porque borrarlo rompería su cadena de comprobación. Los sobres que nadie recoge caducan a los 14 días.

---

## 4. App Store — Etiquetas de privacidad

Recomendación conservadora:

| Categoría | Tipo | Uso | ¿Vinculado a la identidad? | ¿Rastreo? |
| :--- | :--- | :--- | :--- | :--- |
| Identificadores | ID del dispositivo (identidad pública y token de avisos) | Funcionalidad de la app | No | No |

Todo lo demás: **no se recoge**. El contenido de la bóveda viaja cifrado de extremo a extremo y el desarrollador no puede leerlo. Confirma con la guía vigente de Apple cómo declarar los datos cifrados de extremo a extremo.

### Cumplimiento de exportación (cifrado)

La app usa cifrado para proteger los datos de la persona usuaria. En App Store Connect habrá que responder si usa cifrado «no exento». Las apps de mercado masivo que cifran para proteger datos personales suelen estar exentas, pero **la respuesta y la clave `ITSAppUsesNonExemptEncryption` deben confirmarse con asesoría**, porque TapKeyPass implementa criptografía propia del protocolo (sobre primitivas estándar).

---

## 5. Imágenes (con el kit de lanzamiento)

- **Play:** icono de 512 × 512, imagen destacada de 1024 × 500 y de 2 a 8 capturas de teléfono.
- **App Store:** capturas para iPhone de 6,9" (1320 × 2868 o 1290 × 2796) y de 6,5" si el panel lo pide. Las de iPad no hacen falta (`supportsTablet: false`).
- Capturas sugeridas: 1) aprobar un acceso con un toque, 2) bóveda con espacios, 3) salud de la bóveda, 4) vincular con el código de seguridad, 5) kit de recuperación.

**Ing. Heri Espinosa**
