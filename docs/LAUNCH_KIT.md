# Kit de lanzamiento de TapKeyPass

**Autor:** Ing. Heri Espinosa
**Fecha:** 17 de diciembre de 2026

Este kit reúne lo necesario para anunciar TapKeyPass: los mensajes clave, los textos de presentación en tres largos, las respuestas a las preguntas difíciles, las piezas gráficas y un calendario de lanzamiento. Todo sigue la marca **Dirección B · «Llave»** ([design-app/BRAND.md](../design-app/BRAND.md)) y la regla del proyecto: **solo afirmamos lo que el código y las pruebas demuestran** ([CLAIMS.md](CLAIMS.md)).

---

## 1. El mensaje

### La idea central

> **Tu teléfono es la llave.**
> *Your phone is the key.*

### Tres pilares (en este orden)

1. **Tus contraseñas no viven en la nube.** Están en tu teléfono, cifradas. El navegador solo recibe la que apruebas con un toque, y no la guarda.
2. **Seguridad que se puede comprobar.** Cifrado híbrido post-cuántico (ML-KEM-1024 + X25519), código abierto bajo AGPL y cada afirmación ligada a una prueba automática.
3. **Sirve para una persona y para un equipo.** Espacios por cliente, roles, consola con inicio de sesión de la empresa y una auditoría que delata cambios.

### Palabras que usamos y palabras que evitamos

| Usamos | Evitamos |
| :--- | :--- |
| «Aprueba con un toque» | «Seguridad de nivel militar» |
| «Se puede comprobar» | «Inhackeable», «el más seguro del mundo» |
| «Híbrido post-cuántico» | «A prueba de cuánticos» (no se puede garantizar) |
| «El relay no puede leerlo» | «Nadie podrá jamás…» |
| «Aún sin auditoría externa» (cuando preguntan) | Callar que no hay auditoría externa |

---

## 2. Textos de presentación

### Una línea (≈ 15 palabras)

- **es:** TapKeyPass guarda tus contraseñas en el teléfono y las usa en el navegador con un toque.
- **en:** TapKeyPass keeps your passwords on your phone and uses them in your browser with a tap.

### Un párrafo (≈ 60 palabras)

- **es:** TapKeyPass es un gestor de contraseñas donde la bóveda vive en tu teléfono, no en la nube. Cuando un sitio te pide entrar, apruebas en el teléfono y la extensión del navegador escribe la credencial sin guardarla. El canal usa cifrado híbrido post-cuántico ML-KEM-1024 + X25519, y el código es abierto bajo AGPL.
- **en:** TapKeyPass is a password manager whose vault lives on your phone, not in the cloud. When a site asks you to sign in, you approve on your phone and the browser extension types the credential without storing it. The channel uses hybrid post-quantum encryption, ML-KEM-1024 + X25519, and the code is open source under the AGPL.

### Nota completa (≈ 150 palabras)

**es:**
> TapKeyPass nace de una pregunta simple: ¿por qué nuestras contraseñas tienen que vivir en la nube o en el navegador, si casi siempre tenemos el teléfono en la mano? En TapKeyPass, la bóveda vive cifrada en el teléfono. La extensión del navegador no guarda ninguna contraseña: le pide al teléfono la credencial, la persona la aprueba con un toque y su huella, y la extensión la escribe en el formulario.
>
> La conexión entre el navegador y el teléfono combina criptografía post-cuántica (ML-KEM-1024) y clásica (X25519), y cada dispositivo firma con ML-DSA-87 y Ed25519. El servidor que los conecta solo reenvía bytes cifrados.
>
> Para equipos, TapKeyPass suma espacios compartidos, roles, una consola con el inicio de sesión de la empresa y una auditoría encadenada que delata cualquier cambio. El código es abierto bajo AGPL-3.0, y cada afirmación de seguridad del sitio apunta a la prueba automática que la demuestra.

**en:**
> TapKeyPass starts from a simple question: why should our passwords live in the cloud or in the browser, when our phone is almost always in our hand? In TapKeyPass, the vault lives encrypted on the phone. The browser extension stores no passwords: it asks the phone for the credential, the user approves it with a tap and a fingerprint, and the extension types it into the form.
>
> The connection between browser and phone combines post-quantum (ML-KEM-1024) and classical (X25519) cryptography, and every device signs with ML-DSA-87 and Ed25519. The server that connects them only forwards encrypted bytes.
>
> For teams, TapKeyPass adds shared workspaces, roles, a console with the company's single sign-on and a chained audit log that reveals any change. The code is open source under AGPL-3.0, and every security claim on the site points to the automated test that proves it.

---

## 3. Preguntas difíciles (prepararlas antes del anuncio)

| Pregunta | Respuesta corta |
| :--- | :--- |
| ¿Tiene una auditoría externa? | Todavía no. Es la prioridad antes de un lanzamiento amplio. Mientras tanto, el código es abierto, cada afirmación tiene una prueba automática y el alcance sugerido de la auditoría es público ([THREAT_MODEL.md](THREAT_MODEL.md)). |
| ¿Qué pasa si pierdo el teléfono? | La bóveda se recupera con el kit de 24 palabras o con un respaldo `.tkpv`. Sin ninguno de los dos no hay forma de recuperarla: no existe una puerta trasera. |
| ¿Qué ve el servidor relay? | Bytes cifrados y metadatos: qué dispositivos se comunican, cuándo y desde qué IP. No puede leer ni falsificar el contenido. |
| ¿Por qué post-cuántico, si aún no hay computadores cuánticos capaces? | Porque el tráfico cifrado de hoy se puede guardar para descifrarlo mañana. El esquema es híbrido: si la parte post-cuántica fallara, la clásica sigue protegiendo. |
| ¿Por qué AGPL? | Para que el código que protege a cada persona siga siendo abierto: quien ofrezca una versión modificada de TapKeyPass, incluso como servicio en red (por ejemplo, un relay), debe publicar sus cambios. |
| ¿Cómo ganan dinero? | Con los planes Plus, Equipos y Enterprise. La bóveda local en el teléfono es gratuita. |
| ¿Puedo instalar mi propio relay? | Sí. Es un contenedor Docker con PostgreSQL y políticas para organizaciones. |

---

## 4. Piezas gráficas

**Regla:** solo los colores, tipografías e isotipo de la marca. Nada de escudos, candados genéricos ni degradados de otros gestores. La metáfora es el **toque** y el **teléfono como llave**.

| Pieza | Tamaño | Dónde se usa | Fuente |
| :--- | :--- | :--- | :--- |
| Isotipo | SVG | Todo | `design-app/logo/isotipo.svg`, `isotipo-inverso.svg` |
| Logotipo | SVG | Prensa, sitio | `design-app/logo/logotipo.svg` |
| Icono de app | 1024 × 1024 | App Store, Play (512 × 512) | `design-app/logo/app-icon.svg` → `pnpm brand:assets` |
| Imagen Open Graph | 1200 × 630 | Enlaces compartidos | Ruta `og-image.png` del sitio |
| Capturas de la extensión | 1280 × 800 | Chrome, Edge, AMO | Sandbox (`pnpm sandbox`) + extensión |
| Mosaico promocional | 440 × 280 | Chrome, Edge | Pino `#0E1F1B` de fondo, isotipo en Lima `#C8F03C`, una frase |
| Imagen destacada de Play | 1024 × 500 | Google Play | Misma composición que el mosaico |
| Capturas de la app | Según tienda | Play, App Store | Expo en un teléfono real, modo oscuro y claro |

**Paleta:** Pino `#0E1F1B` · Niebla `#F3F7F4` · Lima `#C8F03C` · Bosque `#1F6B4A` · Musgo `#4E6660` · Salvia `#9DB8AE`.
**Tipografía:** Space Grotesk (titulares), IBM Plex Sans (texto), IBM Plex Mono (códigos).

**Capturas sin datos reales:** usa cuentas de ejemplo del sandbox (`ejemplo.com`, `usuario@ejemplo.com`). Nunca muestres una contraseña real, ni siquiera borrosa.

La página `/press` del sitio ya ofrece el logotipo y la ficha técnica para medios.

---

## 5. Calendario de lanzamiento

| Momento | Tarea |
| :--- | :--- |
| **T − 21 días** | Resolver los bloqueantes de [store/EXTENSION_STORES.md](store/EXTENSION_STORES.md) y [store/MOBILE_STORES.md](store/MOBILE_STORES.md): dominio del relay, política de privacidad publicada y botón de baja del dispositivo. |
| **T − 14 días** | Hacer público el repositorio, activar la etiqueta `v1.0.0` y publicar la versión con los ZIP, `SHA256SUMS` y los SBOM. |
| **T − 14 días** | Enviar la extensión a Chrome, Edge y AMO; enviar la app a Play (prueba interna) y a TestFlight. Las revisiones pueden tardar días. |
| **T − 7 días** | Publicar el sitio con `NEXT_PUBLIC_SITE_URL`, comprobar `/.well-known/security.txt` y los enlaces de descarga. |
| **T − 3 días** | Preparar el anuncio: la nota completa, cinco capturas y un video corto (el guion de [VIDEO_SCRIPT_TTS.md](VIDEO_SCRIPT_TTS.md) sirve de base). |
| **Día T** | Anunciar en el repositorio (versión y README), en el sitio y en comunidades de privacidad y de código abierto. Responder preguntas durante el día con las respuestas de la sección 3. |
| **T + 7 días** | Revisar los issues y los reportes de seguridad, publicar una versión de correcciones si hace falta y agradecer en [SECURITY.md](../SECURITY.md) a quienes reportaron fallos. |

### Cómo medir sin rastrear

El sitio no usa cookies ni analítica, y así debe seguir. Las métricas salen de fuentes que no rastrean a nadie: instalaciones y reseñas en cada tienda, estrellas e issues del repositorio, y correos de contacto.

**Ing. Heri Espinosa**
