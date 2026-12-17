# Fichas de la extensión: Chrome Web Store, Microsoft Edge Add-ons y Firefox (AMO)

**Autor:** Ing. Heri Espinosa
**Fecha:** 17 de diciembre de 2026
**Estado:** borrador para revisar antes de enviar

Este documento reúne todo lo que piden las tres tiendas de extensiones, con textos propios listos para copiar. Los permisos y su justificación salen del manifiesto real (`apps/extension/public/manifest.json`). Los requisitos de las tiendas cambian con frecuencia: confirma tamaños y límites en cada panel al subir.

---

## 0. Antes de enviar

**Resuelto en el código (perfil de tienda):**

- **Relay de producción.** La extensión de tienda se compila con `TKP_RELAY_URL=wss://<tu relay>/ws`. Esa URL pasa a ser el relay por defecto y el manifiesto **no pide ningún permiso de sitio fijo**: los permisos hacia `localhost` y `127.0.0.1` solo existen en la compilación de desarrollo. Una URL que no sea `wss://` con dominio público detiene la compilación, y `pnpm release:extension --release` se niega a empaquetar un build de desarrollo. El relay de producción debe aceptar los orígenes `chrome-extension://*` y `moz-extension://*` en `RELAY_ALLOWED_ORIGINS` (ya están en el valor por defecto).
- **Paquetes firmados.** El flujo `.github/workflows/release.yml` compila, empaqueta de forma reproducible y firma cada ZIP, el `SHA256SUMS` y los SBOM con una atestación de procedencia (Sigstore). Se dispara al empujar la etiqueta `v1.0.0`.

**Pendiente de tu parte:**

1. **Variable del repositorio `TKP_RELAY_URL`** (GitHub → Settings → Secrets and variables → Actions → Variables) con la URL pública del relay, por ejemplo `wss://relay.tapkeypass.dev/ws`. Debe ser el mismo relay que usa la app (`EXPO_PUBLIC_RELAY_URL` del perfil `production` de `apps/mobile/eas.json`).
2. **URL de la política de privacidad.** Publicar el sitio y usar `<URL del sitio>/es/legal/privacy` (y `/en/legal/privacy`). La política es un borrador para revisión legal.
3. **Repositorio público.** La AGPL obliga a ofrecer el código fuente, AMO lo pide para revisar código compilado (sección 4) y las atestaciones gratuitas de GitHub lo exigen.
4. **Imágenes.** Las capturas y los mosaicos promocionales se hacen con el kit de lanzamiento ([LAUNCH_KIT.md](../LAUNCH_KIT.md)).

---

## 1. Textos comunes

### Nombre (del manifiesto, localizado)

- **es:** TapKeyPass — Credenciales post-cuánticas desde tu teléfono
- **en:** TapKeyPass — Post-quantum credentials from your phone

### Descripción corta (del manifiesto, máximo 132 caracteres)

- **es:** Rellena tus accesos desde la app TapKeyPass del teléfono con cifrado híbrido post-cuántico (ML-KEM-1024 + X25519).
- **en:** Fill your sign-ins from the TapKeyPass phone app with hybrid post-quantum encryption (ML-KEM-1024 + X25519).

### Descripción larga — español

```
Tus contraseñas viven en tu teléfono. Esta extensión no guarda ninguna.

Cuando entras a un sitio, la extensión le pide la credencial a la app TapKeyPass de tu teléfono. Tú la apruebas con un toque y tu huella o tu cara, y la extensión la escribe en el formulario de la pestaña activa. Nada más.

CÓMO FUNCIONA
• Vinculas el navegador una sola vez escaneando un código QR con la app.
• Comparas un código de seguridad en las dos pantallas para confirmar que nadie se metió en medio.
• Después, cada vez que necesitas entrar, apruebas desde el teléfono.

SEGURIDAD QUE SE PUEDE COMPROBAR
• Canal cifrado híbrido ML-KEM-1024 + X25519: un atacante tendría que romper las dos familias de criptografía, la post-cuántica y la clásica.
• Cada dispositivo firma con ML-DSA-87 y Ed25519; las dos firmas son obligatorias.
• Coincidencia estricta de dominio: un sitio parecido al original no recibe tu credencial.
• El servidor que conecta tus dispositivos solo reenvía bytes cifrados; no puede leerlos.
• Código abierto bajo AGPL-3.0. Cada afirmación de seguridad apunta al código y a la prueba automática que la demuestra.

TAMBIÉN
• Códigos 2FA (TOTP) enviados desde el teléfono.
• Llaves de acceso (passkeys) con el teléfono como autenticador, si lo activas.
• Guardar en el teléfono un acceso que escribiste a mano.
• Atajo de teclado (Alt+Shift+K) y menú contextual.

LO QUE NO HACE
• No guarda contraseñas en el navegador.
• No lee las páginas que visitas salvo la pestaña activa cuando tú lo pides, o los sitios que activas uno a uno.
• No incluye analítica ni publicidad.

Necesitas la app TapKeyPass en tu teléfono (Android o iOS).
```

### Descripción larga — English

```
Your passwords live on your phone. This extension stores none of them.

When you sign in to a site, the extension asks the TapKeyPass app on your phone for the credential. You approve it with a tap and your fingerprint or face, and the extension types it into the form on the active tab. That's all.

HOW IT WORKS
• Link your browser once by scanning a QR code with the app.
• Compare a safety code on both screens to confirm nobody is in the middle.
• From then on, approve each sign-in from your phone.

SECURITY YOU CAN VERIFY
• Hybrid ML-KEM-1024 + X25519 encrypted channel: an attacker would have to break both families of cryptography, post-quantum and classical.
• Every device signs with ML-DSA-87 and Ed25519; both signatures are required.
• Strict domain matching: a look-alike site does not get your credential.
• The server that connects your devices only forwards encrypted bytes; it cannot read them.
• Open source under AGPL-3.0. Every security claim points to the code and the automated test that proves it.

ALSO
• 2FA codes (TOTP) sent from your phone.
• Passkeys with your phone as the authenticator, if you turn it on.
• Save to your phone a sign-in you typed by hand.
• Keyboard shortcut (Alt+Shift+K) and context menu.

WHAT IT DOESN'T DO
• It doesn't store passwords in the browser.
• It doesn't read the pages you visit, except the active tab when you ask, or sites you turn on one by one.
• No analytics, no ads.

Requires the TapKeyPass app on your phone (Android or iOS).
```

### Propósito único (Chrome lo pide en una frase)

- **es:** Rellenar formularios de inicio de sesión con credenciales que la persona aprueba en la app TapKeyPass de su teléfono.
- **en:** Fill sign-in forms with credentials the user approves in the TapKeyPass phone app.

---

## 2. Justificación de permisos

| Permiso | Para qué se usa (texto para la tienda) |
| :--- | :--- |
| `activeTab` | Escribir la credencial aprobada en el formulario de la pestaña que la persona tiene abierta, solo cuando lo pide (clic, atajo o menú). |
| `scripting` | Insertar el script que localiza los campos de usuario, contraseña y código 2FA en esa pestaña. |
| `storage` | Guardar la configuración de la extensión y la identidad cifrada del navegador vinculado. Nunca guarda contraseñas. |
| `contextMenus` | Ofrecer «Rellenar con TapKeyPass» en el menú del botón derecho. |
| `optional_host_permissions` `https://*/*` | No se concede al instalar. Se pide **sitio por sitio** solo si la persona activa el rellenado automático en un sitio concreto. |

**Sin permisos de sitio fijos.** La versión de tienda no declara `host_permissions`: habla con el relay por WebSocket (no requiere permiso de sitio) y por HTTPS con CORS (el relay autoriza el origen de la extensión). Si la tienda pregunta por el acceso a sitios, la respuesta es «ninguno al instalar; los sitios que la persona active, uno a uno».

**Código remoto:** no. Todo el código va dentro del paquete; la CSP de MV3 es `script-src 'self'; object-src 'none'; base-uri 'none'`.

---

## 3. Chrome Web Store y Microsoft Edge Add-ons

Los dos usan el mismo paquete: `tapkeypass-extension-chromium-<versión>.zip`.

### Categoría

- Chrome: **Productividad → Herramientas** (o la categoría de gestores de contraseñas, si el panel la ofrece).
- Edge: **Productividad**.

### Prácticas de privacidad (Chrome) — respuestas recomendadas

| Pregunta | Respuesta recomendada | Motivo |
| :--- | :--- | :--- |
| ¿Maneja «información de autenticación»? | **Sí** | La extensión recibe la credencial aprobada y la escribe en el formulario. Es mejor declararlo aunque no la guarde ni la envíe al desarrollador. |
| ¿Otros tipos de datos (personales, salud, financieros, ubicación, historial, actividad, contenido de sitios)? | **No** | No los recoge. El contenido de la página solo se usa en la pestaña activa para localizar los campos. |
| Certificación: no se venden datos a terceros | ✔ | |
| Certificación: no se usan ni transfieren datos con fines ajenos al propósito único | ✔ | |
| Certificación: no se usan para solvencia crediticia ni préstamos | ✔ | |

> Revisa estas respuestas con quien revise la política de privacidad: deben decir exactamente lo mismo.

### Imágenes (confirmar en el panel)

- Icono de 128 × 128 (ya está en `apps/extension/public/icons/icon-128.png`).
- De 1 a 5 capturas de 1280 × 800 o 640 × 400.
- Mosaico promocional pequeño de 440 × 280.
- Edge: logotipo de 300 × 300.

### Notas para la revisión (campo de texto para el equipo revisor)

```
TapKeyPass is a companion extension: credentials are stored and approved in the TapKeyPass phone app, and the extension only fills the form on the active tab. It requests no host permissions at install time; it talks to its relay over WebSocket and CORS-enabled HTTPS. To test without a phone, the public repository includes a sandbox (pnpm sandbox) and an end-to-end test that drives the full flow. Source code (AGPL-3.0): <repository URL>, tag v<version>. The package is reproducible and signed by CI: the SHA-256 of this ZIP is in SHA256SUMS on the release page, and "gh attestation verify <zip> --repo <owner>/<repo>" checks its build provenance.
```

---

## 4. Firefox Add-ons (AMO)

Paquete: `tapkeypass-extension-firefox-<versión>.zip` (identificador fijo `{80f1e047-a96a-41e3-951c-4ecad6f9a9b9}`, Firefox 142 o superior).

- **Recogida de datos:** el manifiesto ya declara `data_collection_permissions: { required: ["none"] }`. La extensión no envía datos al desarrollador; lo que viaja al relay va cifrado de extremo a extremo.
- **Código fuente para revisión:** AMO pide el código original cuando el paquete está compilado con un empaquetador (Vite). Sube un ZIP de la etiqueta del repositorio, o enlázala, con estas instrucciones:

```
Build requirements: Node.js 24, pnpm 12.11.2.
1. pnpm install --frozen-lockfile
2. TKP_RELAY_URL=<relay URL from the release notes> pnpm build
3. pnpm --filter @tapkeypass/extension build:firefox
4. pnpm release:extension --release
The resulting release/extension/tapkeypass-extension-firefox-<version>.zip is byte-for-byte identical to the uploaded package (see SHA256SUMS).
```

- **Validación previa:** `pnpm --filter @tapkeypass/extension lint:firefox` (`web-ext lint`) debe terminar sin errores. El CI ya lo ejecuta. Hoy da 0 errores y 5 advertencias, todas de librerías de terceros, que conviene explicar en las notas para la revisión:

```
web-ext lint warnings come from bundled third-party libraries, not from TapKeyPass code:
- DANGEROUS_EVAL (content-script.js, service-worker.js, popup): the static text of Zod 4's `allowsEval` feature probe (`new Function("")` inside try/catch). Every entry point configures Zod with `jitless: true` before anything else, so the probe never runs; even if it did, the MV3 CSP (script-src 'self') would block it. No string is ever evaluated.
- UNSAFE_VAR_ASSIGNMENT (popup): React DOM's internal innerHTML handling. The popup never uses dangerouslySetInnerHTML.
```
- **Categoría:** Privacidad y seguridad.
- **Licencia en AMO:** GNU Affero General Public License v3.0 o posterior.

---

## 5. Después de publicar

- Enlazar las tres fichas desde la página de descargas del sitio (`/download`).
- La versión del repositorio con los dos ZIP, `SHA256SUMS` y los SBOM (`release/sbom/*.cdx.json`) la crea el flujo de publicación al empujar la etiqueta; sube a cada tienda el ZIP de esa versión, no uno compilado a mano.
- Las tiendas vuelven a firmar el paquete: lo que se verifica con `SHA256SUMS` es el ZIP enviado, no el archivo instalado en el navegador.

**Ing. Heri Espinosa**
