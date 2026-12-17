# Manual de Usuario — TapKeyPass

**Autor:** Ing. Heri Espinosa  
**Idioma:** Español (Guía paso a paso pensada también como referencia directa de demostración y narración)

---

## 1. ¿Qué es TapKeyPass?

TapKeyPass te permite guardar las credenciales de todos tus servicios web (como **Google, AWS, GitHub, Facebook, Outlook o Hotmail**) de forma cifrada únicamente en tu teléfono móvil, y rellenar formularios en tu computadora con un solo toque, sin escribir contraseñas en el teclado y sin almacenarlas en el navegador.

---

## 2. Instalación Paso a Paso

### 2.1. Puesta en marcha del Servidor Relay local
1. Abre una terminal en la carpeta raíz del proyecto `Tap_key_pass`.
2. Instala las dependencias ejecutando:
   ```powershell
   pnpm install
   ```
3. Compila todos los módulos y genera el paquete de la extensión:
   ```powershell
   pnpm build
   ```
4. Inicia el servidor relay:
   ```powershell
   pnpm dev:relay
   ```
   Verás el mensaje `TapKeyPass Zero-Knowledge Relay Server activo` escuchando en el puerto `8787`.

### 2.2. Instalación de la Extensión en Google Chrome, Edge o Brave
1. Abre el navegador y escribe en la barra de direcciones: `chrome://extensions/`.
2. Activa el interruptor **Modo de desarrollador** en la esquina superior derecha.
3. Haz clic en **Cargar descomprimida**.
4. Selecciona la carpeta `apps/extension/dist`.
5. Haz clic en el ícono de piezas del navegador y fija **TapKeyPass** para tenerlo siempre a mano.

### 2.3. Inicio de la Aplicación Móvil
1. En una segunda terminal, ejecuta:
   ```powershell
   pnpm dev:mobile
   ```
2. Escanea el código QR de Expo con tu dispositivo (o presiona `a` para emulador Android / `i` para simulador iOS).

### 2.4. Apariencia: modo claro u oscuro
TapKeyPass sigue la apariencia de tu sistema. Si tu computadora o tu teléfono están en modo oscuro, verás el fondo verde pino con el acento lima; en modo claro, el fondo niebla con el acento verde bosque. No hay que configurar nada: cambia la apariencia del sistema y la extensión y la app se adaptan solas. Ambos modos cumplen el contraste WCAG AA.

El icono de TapKeyPass es un **teléfono con dientes de llave** y un punto lima: búscalo en la barra de extensiones del navegador (fíjalo con el icono de la pieza de rompecabezas) y en la pantalla de inicio del teléfono.

---

## 3. Uso Diario — Flujo Completo

### Paso 1: Desbloquear tu bóveda y guardar una cuenta
1. Abre **TapKeyPass** en tu móvil y pulsa **«Desbloquear con biometría»** (Face ID, huella o código del dispositivo).
2. Pulsa el botón **`+`** en la esquina inferior derecha.
3. Selecciona un servicio popular del carrusel (por ejemplo **GitHub**, **AWS** u **Outlook**); el logo vectorial, el color y el dominio se completarán automáticamente.
4. Escribe tu correo o usuario y pulsa **«Generar segura»** si deseas crear una contraseña fuerte de 22 caracteres aleatorios.
5. Pulsa **«Guardar cifrada»**.

### Paso 2: Vincular el móvil con la extensión mediante QR
1. Haz clic en el ícono de **TapKeyPass** en tu navegador.
2. Verifica la URL del servidor relay (por defecto `ws://127.0.0.1:8787/ws`; si usas un teléfono físico en la misma red Wi-Fi, ingresa `ws://<IP-DE-TU-PC>:8787/ws` y pulsa **Guardar relay**).
3. Pulsa **«Vincular app móvil (QR)»**. Aparecerá un código QR válido durante 90 segundos.
4. En tu móvil, entra a la pestaña **Escanear QR** y apunta la cámara al código QR de la pantalla.
5. En menos de un segundo, ambos dispositivos completarán el acuerdo criptográfico post-cuántico **ML-KEM-1024 + X25519** y mostrarán el estado **Emparejado**. La extensión indica en su encabezado la suite activa.
6. Por seguridad, el teléfono **nunca envía tu bóveda completa** al navegador: solo envía la cuenta que tú tocas y autorizas con biometría.

### Paso 3: Detectar campos y autocompletar en un toque
1. Navega en tu computadora hacia cualquier página de inicio de sesión o registro (por ejemplo `https://github.com/login`).
2. Abre la extensión **TapKeyPass** y pulsa **«Detectar y resaltar campos»**.
3. Verás que los campos de **Usuario / Correo** y **Contraseña** se rodean temporalmente con un borde de color y una etiqueta flotante **TapKeyPass** confirmando exactamente dónde se escribirán los datos.
4. En tu teléfono móvil aparecerá automáticamente el aviso verde **«Navegador listo para rellenar»** y las cuentas correspondientes a ese dominio subirán al primer lugar de la lista.
5. Toca la cuenta deseada y autoriza con tu huella o Face ID.
6. Al instante, la extensión borrará cualquier texto previo de los campos, inyectará tu correo y tu contraseña, notificará al framework web (React, Vue, Angular, etc.) y limpiará de memoria los secretos.

---

## 4. Navegadores de Confianza: Sin QR Después de la Primera Vez

### Paso 1: Confirmar el código de seguridad
1. Después de escanear el QR, el teléfono muestra la ventana **«¿Confías en este navegador?»** con 30 dígitos en 6 grupos.
2. La ventana de la extensión muestra **«Verifica el código de seguridad»** con otros 30 dígitos.
3. Compara los dos códigos grupo por grupo:
   - Si son idénticos, toca **«Los códigos coinciden»**. El navegador queda de confianza.
   - Si hay una sola diferencia, toca **«No coinciden»**. La sesión se corta por seguridad; vuelve a vincular desde cero.

### Paso 2: Reconexión automática
- Al abrir el navegador y desbloquear TapKeyPass en el teléfono, ambos se encuentran solos, sin QR. La extensión muestra **«Teléfono de confianza: …»** y el teléfono el aviso **«Reconectado sin QR»**.
- Si tienes varios navegadores, entra a **Sincronía → Navegadores de confianza** y toca **«Conectar ahora»** en el que quieras usar.

### Paso 3: Revocar un dispositivo
- **Desde el teléfono:** Sincronía → Navegadores de confianza → **Revocar**.
- **Desde el navegador:** en la ventana de la extensión, **«Olvidar este teléfono»**.
- Si el otro dispositivo está conectado, también olvida el vínculo. Si no lo está, revócalo también allí.

## 5. Privacidad en el Teléfono
- **Mostrar contraseña:** pide tu huella, rostro o PIN. Se vuelve a ocultar sola a los 30 segundos.
- **Copiar contraseña o código 2FA:** usa los botones **«Copiar…»**. El portapapeles se borra solo a los 30 segundos, salvo que hayas copiado otra cosa después.
- **Capturas de pantalla:** TapKeyPass las bloquea; en el selector de apps recientes la pantalla aparece difuminada.
- **Bloqueo de pantalla obligatorio:** si tu teléfono no tiene PIN, patrón ni biometría, TapKeyPass no abrirá la bóveda. Configura uno en los ajustes del sistema.

## 6. Espacios y Tipos de Elemento

Los **espacios** te permiten separar tus secretos: por ejemplo, «Personal» para lo tuyo y un espacio por cada cliente. Cada espacio tiene **su propia clave de cifrado**, creada en tu teléfono.

### Paso 1: Crear un espacio
1. En la pestaña **Bóveda**, desliza la fila de espacios que está bajo el buscador.
2. Toca **«Nuevo espacio»**.
3. Escribe el nombre, elige el tipo (Personal, Cliente o Equipo), un color y un icono.
4. Toca **«Crear espacio»**. La bóveda pasa a mostrar ese espacio; toca **«Todos»** para ver todo de nuevo.

### Paso 2: Guardar un elemento
1. Toca el botón **+** de la bóveda.
2. Arriba elige el tipo: **Cuenta web**, **Nota segura** o **Secreto de API**.
3. Elige el espacio donde se guardará.
4. Completa el formulario y toca **«Guardar»**.
   - **Nota segura:** título y contenido libre (por ejemplo, claves de un router o códigos de recuperación).
   - **Secreto de API:** nombre, secreto o token, entorno (Producción, Pruebas o Desarrollo), endpoint HTTPS opcional y fecha de caducidad opcional en formato AAAA-MM-DD.

### Paso 3: Ver, copiar o mover
- Al abrir una nota o un secreto, el contenido aparece oculto. **«Mostrar»** pide tu huella, rostro o PIN y se vuelve a ocultar a los 30 segundos.
- **«Copiar»** usa el portapapeles seguro, que se borra solo a los 30 segundos.
- En **«Mover a otro espacio»** eliges el destino; el elemento se vuelve a cifrar con la clave de ese espacio.
- Un espacio solo se puede borrar cuando está vacío: así un toque accidental nunca elimina secretos.

> **Actualización automática:** si venías de una versión anterior, la primera vez que desbloquees la bóveda TapKeyPass la convertirá al nuevo formato y pondrá todas tus cuentas en el espacio «Personal». Antes guarda una copia; si algo falla, restaura la versión anterior sin perder nada.

---

## 7. Salud de la Bóveda

La pestaña **Salud** revisa tus cuentas web **en el propio teléfono, sin conexión**, y te da una puntuación de 0 a 100.

### Paso 1: Leer la puntuación
- **90 o más:** Excelente. **70 a 89:** Buena. **50 a 69:** Mejorable. **Menos de 50:** En riesgo.

### Paso 2: Seguir las acciones sugeridas
Las acciones aparecen de la más urgente a la menos urgente. Toca una cuenta de la lista para abrirla y corregirla:
1. **Contraseña filtrada:** cámbiala cuanto antes.
2. **Contraseña débil:** genera una nueva con el generador de TapKeyPass.
3. **Contraseña repetida:** usa una contraseña distinta en cada cuenta.
4. **Más de un año sin cambios:** renuévala, empezando por las cuentas importantes.
5. **Sin verificación en dos pasos:** el servicio la ofrece; actívala y guarda el código TOTP en TapKeyPass.

### Paso 3: Comprobar filtraciones (opcional)
1. En la tarjeta **«Comprobar filtraciones»**, lee la explicación.
2. Toca **«Comprobar ahora»**. Verás el progreso, por ejemplo «Comprobando… 3 de 10».
3. Qué sale de tu teléfono: por cada contraseña, solo los **5 primeros caracteres** de su huella. La comparación final se hace en el teléfono, así que tus contraseñas nunca se envían.
4. El resultado se guarda cifrado dentro de la bóveda. Si cambias una contraseña, su resultado anterior se descarta.

---

## 8. Protección Anti-Phishing

Si intentas enviar una credencial de `facebook.com` mientras la pestaña activa en tu navegador es un sitio clonado como `facebook.com.sitio-falso.net`:
- El móvil te mostrará una alerta de confirmación antes de enviarla.
- La extensión bloqueará automáticamente la inyección y mostrará el cuadro rojo **«Advertencia Anti-Phishing»** indicando ambos dominios para que puedas cancelar con un solo clic.

---

## 9. Respaldo y Restauración Cifrada (`.tkpv`)

1. En la app móvil, abre la pestaña **Sincronía**.
2. En la tarjeta **Respaldo cifrado (.tkpv — Argon2id)**, introduce una contraseña maestra de respaldo de al menos 8 caracteres.
3. Pulsa **«Exportar respaldo .tkpv»** para guardar o compartir tu archivo completamente cifrado.
4. Para restaurar tus cuentas en otro dispositivo, introduce la misma contraseña maestra y pulsa **«Importar respaldo .tkpv»**.
5. Los respaldos nuevos incluyen tus espacios, notas y secretos de API. Los respaldos de versiones anteriores también se pueden importar: sus cuentas entran en el espacio «Personal».

---

## 9-bis. Kit de Recuperación de 24 Palabras

Si pierdes o cambias de teléfono, un código de 24 palabras te devuelve toda tu bóveda. TapKeyPass nunca guarda esas palabras: solo las tienes tú, en papel.

### Paso 1: Crear el código

1. Abre la pestaña **Sincronía** y busca la tarjeta **Kit de recuperación**.
2. Elige el idioma de las palabras (español o inglés).
3. Toca **Crear código de 24 palabras**.

### Paso 2: Anotarlo en papel

1. Escribe las 24 palabras en orden, a mano.
2. No les hagas foto ni las copies en otra app. Quien las tenga puede abrir tu bóveda.
3. Toca **Ya las anoté**.

### Paso 3: Comprobar y activar

1. La app te pide tres palabras al azar. Escríbelas.
2. Toca **Activar recuperación**. Se guarda en el relay una copia cifrada que el relay no puede abrir.
3. Verás **Recuperación activa**. La copia se actualiza sola cada vez que cambias la bóveda.

Para desactivarla, toca **Desactivar recuperación**. La copia cifrada se borra del relay y el código deja de servir.

### Paso 4: Recuperar en un teléfono nuevo

1. Instala TapKeyPass y, en la pantalla de bloqueo, toca **¿Teléfono nuevo? Recupera tu bóveda**.
2. Escribe las 24 palabras separadas por espacios. No importan las mayúsculas ni los acentos. El contador te dice cuántas llevas.
3. Toca **Recuperar mi bóveda**. Si el teléfono ya tenía una bóveda, la app te pide confirmar que quieres reemplazarla.
4. Desbloquea con la biometría del teléfono nuevo. Vuelve a vincular tus navegadores con el QR.

## 9-ter. Avisos del Buzón

- Debajo del kit de recuperación está el interruptor **Avisos del buzón**. Al activarlo, el teléfono pide permiso de notificaciones.
- Los avisos no llevan contenido: solo dicen que hay algo nuevo. Nunca muestran cuentas ni contraseñas.
- Si un navegador te desvincula mientras el teléfono está apagado, te enterarás la próxima vez que abras la app, con o sin avisos.

## 9-quater. Usar tu Bóveda en Otro Teléfono

Puedes tener la misma bóveda en varios teléfonos o tabletas. Cada cambio llega cifrado a los demás.

### Paso 1: Mostrar el código en el teléfono que ya tiene la bóveda

1. Abre la pestaña **Sincronía** y busca la tarjeta **Teléfonos vinculados**.
2. Toca **Vincular otro teléfono**. Aparece un código QR que caduca a los 10 minutos.

### Paso 2: Escanearlo con el teléfono nuevo

1. En el teléfono nuevo, instala TapKeyPass y desbloquéalo.
2. Abre la pestaña **Escáner** y apunta al QR del otro teléfono.
3. Toca **Unirme**. Si el teléfono nuevo ya tenía elementos, el botón dice **Reemplazar y unirme**.

### Paso 3: Comparar el código de seguridad

1. Los dos teléfonos muestran un código de 30 dígitos. Deben ser idénticos.
2. Si coinciden, en el teléfono que tiene la bóveda toca **Los códigos coinciden: vincular** y confirma con tu huella o rostro.
3. En unos segundos el teléfono nuevo muestra **Listo: este teléfono ya tiene tu bóveda**.

Para dejar de usar un teléfono, toca **Desvincular** junto a su nombre. Deja de recibir cambios, pero lo que ya tenía sigue ahí: bórralo en ese teléfono si lo vas a regalar o vender.

## 9-quinquies. Compartir un Espacio con Otra Persona

Comparte, por ejemplo, el espacio de un cliente con tu equipo. Tu espacio personal nunca se comparte.

### Paso 1: La otra persona muestra su código

1. En su teléfono, abre **Sincronía › Espacios compartidos** y toca **Recibir un espacio compartido**.

### Paso 2: Tú la invitas

1. En la bóveda, elige el espacio y toca **Gestionar espacio**.
2. Toca **Abrir el escáner** y escanea el código de la otra persona.
3. Elige el permiso: **Lector** (solo puede ver) o **Editor** (puede ver y modificar).
4. Toca **Invitar** y confirma con tu huella o rostro. Comparad el código de seguridad que aparece en los dos teléfonos.

### Paso 3: La otra persona acepta

1. La invitación aparece en su tarjeta **Espacios compartidos**, con tu nombre y el mismo código de seguridad.
2. Al tocar **Aceptar**, el espacio le llega la próxima vez que abras la app.

### Paso 4: Gestionar los miembros

- En **Gestionar espacio** ves a cada miembro con su permiso.
- **Sacar** a alguien renueva la clave del espacio para los demás. Lo que ya vio no se puede borrar de su teléfono.
- Si te compartieron un espacio, puedes tocar **Salir del espacio**: se borra de tu teléfono.

## 9-sexies. Formas Rápidas de Rellenar una Página

Además del botón **Detectar y resaltar campos** del Popup, tienes tres atajos. Todos preparan la pestaña en la que estás y avisan al teléfono:

1. **Botón dentro del campo:** en los sitios donde TapKeyPass está activo, aparece un pequeño botón con la llave de TapKeyPass a la derecha del campo de usuario o contraseña. Púlsalo.
2. **Atajo de teclado:** pulsa **Alt + Shift + K**. Puedes cambiarlo en la página de atajos de extensiones del navegador.
3. **Menú contextual:** haz clic derecho en la página o en un campo y elige **Rellenar con TapKeyPass**.

Después, en el teléfono, toca la cuenta y confírmala con tu huella o rostro, como siempre.

### Activar TapKeyPass siempre en un sitio (opcional)

Por defecto, TapKeyPass no lee ninguna página hasta que se lo pides. Si usas un sitio a menudo:

1. Abre el sitio (debe ser `https://`) y abre el Popup de la extensión.
2. Activa el interruptor **TapKeyPass en este sitio**. El navegador te pedirá permiso solo para ese sitio.
3. Desde ese momento verás el botón dentro de los campos y el ofrecimiento de guardar accesos nuevos sin pulsar nada antes.

Para desactivarlo, apaga el mismo interruptor: el permiso se retira.

## 9-septies. Guardar en el Teléfono un Acceso Nuevo

Cuando escribes a mano un usuario y una contraseña en una página donde TapKeyPass está activo y envías el formulario:

### Paso 1: Elegir en el navegador

1. Aparece un aviso propio de TapKeyPass arriba a la derecha: **¿Guardar este acceso en TapKeyPass?**
2. Pulsa **Guardar en el teléfono**, o **Ahora no** si no quieres guardarlo. También puedes decidir desde la tarjeta **Acceso nuevo** del Popup.
3. Si el teléfono no está conectado, el aviso dice **Se enviará en cuanto el teléfono se conecte**. Abre TapKeyPass en el teléfono antes de dos minutos.

### Paso 2: Confirmar en el teléfono

1. En el teléfono aparece la hoja **Guardar inicio de sesión** con el sitio y el usuario. La contraseña nunca se muestra.
2. Si ya tenías esa cuenta con otra contraseña, la hoja propone **Actualizar contraseña**. Si es nueva, eliges el espacio donde guardarla.
3. Corrige el usuario si hace falta y toca **Guardar**. Confirma con tu huella o rostro.

Por seguridad, la contraseña capturada solo se guarda en la memoria del navegador durante dos minutos como máximo y nunca en disco.

## 9-octies. Enviar el Código 2FA al Navegador

Si una cuenta tiene autenticación en dos pasos guardada en TapKeyPass:

1. En el navegador, llega a la pantalla que pide el código de verificación y prepara la pestaña (Popup, botón del campo, atajo o menú).
2. En el teléfono, abre la cuenta y toca **Enviar código al navegador**. Confirma con tu huella o rostro.
3. El código aparece escrito en el campo de la página, también si el sitio usa una cajita por dígito.

Si la pestaña no es del sitio de esa cuenta, el código **no se escribe nunca**. No existe opción para forzarlo.

## 9-nonies. Crear una Cuenta con una Contraseña Generada en el Teléfono

1. En el navegador, abre el formulario de registro de un sitio y prepara la pestaña.
2. En la bóveda del teléfono aparece el aviso de que ese sitio tiene un formulario de registro. Toca **Crear cuenta**.
3. Escribe el usuario o correo de la cuenta y elige el espacio.
4. Toca **Generar, guardar y enviar** y confirma con tu huella o rostro.
5. El teléfono crea una contraseña fuerte de 24 caracteres, la guarda en la bóveda y la escribe en los campos de contraseña y confirmación. Tú solo envías el formulario.

## 9-undecies. Llaves de Acceso con el Teléfono

Una llave de acceso (passkey) sustituye a la contraseña: el sitio guarda una clave pública y tu teléfono firma con la privada, que nunca sale de tu bóveda.

### Paso 1: Activarlo en el navegador

1. Activa **TapKeyPass en este sitio** para el sitio donde quieras usar llaves (ver 9-sexies).
2. En el Popup, activa **Llaves de acceso con el teléfono**. Está apagado por defecto.
3. Recarga la página del sitio.

### Paso 2: Crear una llave

1. En el sitio, elige la opción de crear una llave de acceso (en la configuración de seguridad o al registrarte).
2. En el teléfono aparece la hoja **Llave de acceso** con el sitio y la cuenta. Elige el espacio.
3. Toca **Crear llave** y confirma con tu huella o rostro. La llave queda en la bóveda, en la lista, con el tipo **Llave de acceso**.

### Paso 3: Entrar con la llave

1. En el sitio, elige **Iniciar sesión con llave de acceso**.
2. En el teléfono, elige la cuenta si tienes varias, toca **Iniciar sesión** y confirma con tu huella o rostro.

### Otras opciones de la hoja

- **Usar otro método:** el navegador muestra su propio diálogo (llave del equipo, llave USB, otro teléfono).
- **Cancelar:** el sitio recibe que la operación no se permitió.
- Si el teléfono no tiene llaves de ese sitio o no está conectado, el navegador usa su método sin preguntarte en el teléfono.
- Si la bóveda está bloqueada, la hoja te pide **Desbloquear** primero.

Para borrar una llave, ábrela en la bóveda y toca **Eliminar cuenta**. Bórrala también en la configuración de seguridad del sitio.

## 9-decies. Instalar TapKeyPass en Firefox

1. Genera la versión para Firefox: `pnpm build` y después `pnpm --filter @tapkeypass/extension build:firefox`.
2. En Firefox 142 o posterior, abre `about:debugging`, elige **Este Firefox** y pulsa **Cargar complemento temporario**.
3. Selecciona el archivo `apps/extension/dist-firefox/manifest.json`.

Para comprobar el paquete con la herramienta oficial de Mozilla: `pnpm --filter @tapkeypass/extension lint:firefox`.

## 9-duodecies. El Sitio Público de TapKeyPass

El sitio explica qué es TapKeyPass, cómo protege tus datos y cómo conseguirlo. Está en español y en inglés.

### Paso 1: Abrir el sitio

1. En una computadora con el proyecto instalado, ejecuta `pnpm dev:web`.
2. Abre `http://localhost:3000` en el navegador. El sitio elige el idioma de tu navegador y te lleva a `/es` o a `/en`.

### Paso 2: Recorrer las secciones

- **Cómo funciona:** el emparejamiento de la primera vez y, en pestañas, los cuatro usos diarios: iniciar sesión, guardar una cuenta nueva, código de un solo uso y llave de acceso. Las pestañas se cambian con las flechas del teclado.
- **Seguridad:** dónde vive cada dato, qué ve el servidor y qué no, los parámetros criptográficos y las afirmaciones verificables, cada una con las rutas del código y de las pruebas que la demuestran. El botón **Imprimir o guardar como PDF** produce una versión limpia, sin menús.
- **Planes, Empresas, Preguntas, Roadmap, Descargas y Prensa:** los planes con su estado real, el uso con clientes y equipos, las respuestas directas, lo hecho y lo que viene, cómo compilar hoy cada pieza y la ficha de marca con los logotipos descargables.
- **Legal:** privacidad, términos y cookies. Son borradores pendientes de revisión legal y así lo indican.

### Paso 3: Cambiar de idioma

Pulsa **English** (o **Español**) en la cabecera. Te lleva a la misma página en el otro idioma. El sitio no guarda cookies: la elección queda en la dirección de la página.

### Paso 4: Instalarlo como aplicación (opcional)

En Chrome o Edge, usa **Instalar TapKeyPass** en la barra de direcciones. Las páginas que ya visitaste se abren sin conexión; si abres una nueva sin red, verás la página **Estás sin conexión** con un botón para volver al inicio.

## 9-terdecies. Políticas de tu Organización en un Relay Propio

Esta sección es para quien administra un relay instalado en su propio servidor. Las personas que usan la app solo ven el resultado: una tarjeta **Políticas de tu organización** en la pestaña **Sincronía**.

### Paso 1: Elegir las políticas

En el archivo `.env` del servidor (usa `.env.example` como plantilla) define las que necesites. Todas son opcionales:

- `RELAY_POLICY_ALLOWED_NETWORKS`: redes desde las que se puede usar el relay, por ejemplo `10.0.0.0/8,203.0.113.7`.
- `RELAY_POLICY_ACCESS_HOURS`, `RELAY_POLICY_ACCESS_DAYS` y `RELAY_POLICY_TIMEZONE`: franja de uso, por ejemplo `08:00-19:00`, `mon,tue,wed,thu,fri` y `America/Mexico_City`.
- `RELAY_POLICY_DEVICE_APPROVAL=true`: cada dispositivo nuevo espera tu aprobación.
- `RELAY_POLICY_MAX_DEVICES`: máximo de dispositivos activos.
- `RELAY_POLICY_REQUIRE_KEM1024=true`: solo se admite el cifrado ML-KEM-1024.
- `RELAY_POLICY_MAX_AUTO_LOCK_SECONDS`: bloqueo automático del teléfono, entre 15 y 120 segundos.

Si una variable está mal escrita, el relay no arranca y el registro dice cuál es. Es a propósito: una política mal escrita nunca se ignora en silencio.

### Paso 2: Crear el token de administración

1. Ejecuta el comando que aparece en `.env.example`, junto a `RELAY_ADMIN_TOKEN_SHA256`. Muestra dos líneas: el token y su huella SHA-256.
2. Guarda el token en tu gestor de contraseñas. Pon solo la huella en `RELAY_ADMIN_TOKEN_SHA256`.
3. Reinicia el relay con `docker compose up -d relay-server`.

### Paso 3: Aprobar dispositivos

1. Lista los pendientes: `curl -H "Authorization: Bearer <token>" "https://<tu-relay>/v1/admin/devices?approval=pending"`.
2. Comprueba la plataforma y la hora de alta: deben corresponder a la persona que está configurando su dispositivo.
3. Aprueba: `curl -X POST -H "Authorization: Bearer <token>" "https://<tu-relay>/v1/admin/devices/<deviceId>/approve"`.
4. Para quitar un dispositivo perdido, usa `/revoke` en lugar de `/approve`.

### Paso 4: Comprobar en el teléfono

Abre TapKeyPass, ve a **Sincronía** y busca **Políticas de tu organización**. Verás el plan, el horario, las redes y el bloqueo automático. Si la empresa pide 30 segundos, la bóveda se bloquea a los 30 segundos en segundo plano. El teléfono nunca acepta un bloqueo más largo que el suyo.

## 9-quaterdecies. Organizaciones: Unirte con tu Equipo

Una organización reúne a las personas de una empresa o agencia en el mismo relay. Tus contraseñas siguen solo en tu teléfono; la organización solo sabe qué dispositivos son tuyos y qué rol tienes.

### Paso 1: El operador crea la organización (una vez)

Quien administra el servidor crea la organización y la primera invitación de dueño con el token de administración:

1. `curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"name":"Agencia Norte","plan":"teams"}' "https://<tu-relay>/v1/admin/orgs"`. Anota el `orgId` de la respuesta.
2. `curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"role":"owner"}' "https://<tu-relay>/v1/admin/orgs/<orgId>/invites"`. La respuesta trae el `code`: se muestra una sola vez.

### Paso 2: Unirte desde el teléfono

1. Abre TapKeyPass, ve a **Sincronía** y busca **Organización**.
2. Pega el código de invitación y escribe tu nombre tal como quieres que lo vean en la organización.
3. Toca **Unirme**. El código sirve una sola vez y caduca a las 72 horas.

### Paso 3: Sumar tus navegadores y teléfonos

Con el navegador conectado al teléfono, toca **Sumar mis dispositivos**. El teléfono firma una atestación y se la entrega cifrada al navegador, que la presenta él mismo al relay. Tus teléfonos vinculados la reciben por el buzón. En el plan Gratis caben 1 navegador y 1 teléfono por persona. A partir de entonces, cada vez que el navegador se reconecta, el teléfono comprueba que esté sumado.

### Paso 4: Administrar (dueños y administradores)

Toca **Administrar** en la tarjeta de la organización.

- **Invitar a una persona:** elige su rol y toca **Crear código**. Cópialo y compártelo por un canal de confianza. El portapapeles se borra a los 30 segundos.
- **Invitaciones vigentes:** anula las que ya no hagan falta.
- **Miembros:** cambia el rol de alguien o quítalo. Al quitarlo, todos sus dispositivos se dan de baja en el relay. Si compartía espacios contigo, sácalo también de ellos para que sus claves cambien.

Un administrador gestiona a miembros y lectores; solo un dueño gestiona administradores y dueños. La organización nunca puede quedarse sin dueño.

### Paso 5: Revisar la auditoría

El operador puede leer la auditoría y verificarla con su token de administración (los dueños y administradores tienen las mismas consultas en `/v1/org/audit` con el token de su dispositivo, y la consola web las muestra en pantalla; ver la sección 9-quindecies):

- `curl -H "Authorization: Bearer <token>" "https://<tu-relay>/v1/admin/orgs/<orgId>/audit"`
- `curl -H "Authorization: Bearer <token>" "https://<tu-relay>/v1/admin/orgs/<orgId>/audit/verify"`. Si responde `"ok": true`, ningún evento fue alterado, borrado ni reordenado.

Si eres dueño o administrador, tu teléfono es además **testigo** de la auditoría: cada vez que abres la app comprueba que la historia que ya vio sigue igual. En la tarjeta **Organización** verás «Auditoría comprobada por este teléfono hasta el evento n.º …». Si el relay reescribiera o borrara algo que tu teléfono ya había visto, aparecerá una alerta en rojo: avisa a quien opera el relay y revisa la consola.

## 9-quindecies. La Consola de Administración con el Inicio de Sesión de tu Empresa

La consola es una página web donde las personas de tu empresa administran la organización con su cuenta corporativa (Microsoft Entra ID, Google Workspace, Okta, Keycloak o cualquier proveedor OpenID Connect). La consola nunca ve contraseñas: solo gestiona quién pertenece a la organización.

### Paso 1: Registrar la consola en tu proveedor de identidad (una vez)

1. En tu proveedor, crea una aplicación web de tipo OpenID Connect.
2. Como URL de retorno, escribe la dirección de la consola seguida de `/api/auth/callback`. Por ejemplo, `https://consola.tuempresa.com/api/auth/callback`.
3. Anota el **emisor** (issuer) y el **client_id**. El secreto es opcional: sin él, la consola usa solo PKCE.
4. Si vas a dar acceso por grupos, haz que el proveedor incluya los grupos en el ID token (en muchos proveedores es el alcance `groups`).

### Paso 2: Arrancar la consola

1. Copia `apps/console/.env.example` a `apps/console/.env.local`.
2. Rellena `CONSOLE_PUBLIC_URL`, `CONSOLE_RELAY_URL`, `CONSOLE_OIDC_ISSUER` y `CONSOLE_OIDC_CLIENT_ID` (y `CONSOLE_OIDC_SCOPES` si necesitas los grupos).
3. Ejecuta `pnpm --filter @tapkeypass/console build` y después `pnpm --filter @tapkeypass/console start`. En producción, sírvela detrás de HTTPS.

### Paso 3: Decidir quién entra (el operador del relay)

Enlaza la organización con tu proveedor y elige quién entra y con qué rol. `admin` gestiona invitaciones, miembros y lectores; `auditor` solo mira:

`curl -X PUT -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"issuer":"https://login.tuempresa.com","clientId":"tapkeypass-console","grants":[{"kind":"email","value":"ana@tuempresa.com","role":"admin"},{"kind":"group","value":"Auditoría TI","role":"auditor"}]}' "https://<tu-relay>/v1/admin/orgs/<orgId>/sso"`

Si tu proveedor llama a los grupos de otra forma, añade `"groupsClaim":"roles"` (o el nombre que use). Un correo solo cuenta si el proveedor lo marca como verificado. Para ver la configuración usa `GET` en la misma dirección, y para retirarla, `DELETE`. Los cambios se aplican al momento, también a quien ya tenga la sesión abierta.

### Paso 4: Entrar y administrar

1. Abre la consola y toca **Entrar con la cuenta de mi organización**. Inicia sesión en tu proveedor como siempre.
2. **Miembros:** cambia el rol de una persona con su selector o quítala con **Quitar** (pide confirmación). Al quitarla, todos sus dispositivos se dan de baja en el relay.
3. **Invitaciones:** elige rol y validez, y toca **Crear invitación**. El código aparece una sola vez: cópialo y compártelo por un canal de confianza. **Anular** invalida una invitación sin usar.
4. **Cerrar sesión** está arriba a la derecha. La sesión caduca sola a la hora.

### Paso 5: Comprobar la auditoría y guardar puntos de control

1. Abre **Auditoría**. El recuadro **Verificación independiente** dice si la cadena está íntegra: la consola la recalcula por su cuenta, sin fiarse del relay.
2. Toca **Descargar punto de control** y guarda el archivo en un lugar al que el relay no llegue (por ejemplo, el gestor documental de tu empresa). Hazlo de vez en cuando; por ejemplo, cada mes.
3. Más adelante, en **Archivo de punto de control**, elige ese archivo y toca **Comprobar punto de control**. «Coincide» significa que la historia hasta ese evento no cambió. Si no coincide, alguien reescribió o borró eventos: avisa a quien opera el relay.

## 9-sexdecies. Precios y Pagos del Sitio (para quien lo opera)

Los precios y el proveedor de pagos no están en el código. Viven en un archivo que puedes cambiar sin programar: `apps/web/config/pricing.json`. Al compilar el sitio, ese archivo se valida; si tiene un error, el build se detiene y te dice qué campo está mal.

### Paso 1: Elegir la moneda y el proveedor

1. Abre `apps/web/config/pricing.json`.
2. En `currency`, escribe el código de tres letras de tu moneda: `USD`, `MXN`, `EUR`, `COP`…
3. En `provider`, escribe tu proveedor de pagos: `stripe`, `mercadopago`, `paddle` o `lemonsqueezy`. Si todavía no cobras, déjalo en `null`.

### Paso 2: Decidir qué muestra cada plan

Para cada plan de pago (`plus`, `teams` y `enterprise`) elige un modo:

| Modo | Qué ve la persona en la página de precios |
| :--- | :--- |
| `toBeAnnounced` | «Precio por anunciar». Es el valor inicial. |
| `contactSales` | Un botón para escribirte (al correo de contacto del sitio o, si no hay, a la página Empresas). |
| `priced` | Los precios y, si los configuras, un botón de pago por cada precio. |

### Paso 3: Escribir los precios y los enlaces de pago

1. En tu proveedor, crea un **enlace de pago** (o «link de pago», «checkout») para cada precio. El pago ocurre en la página del proveedor: TapKeyPass nunca ve los datos de la tarjeta.
2. Copia cada enlace en `checkoutUrl`. Debe empezar con `https://` y pertenecer al dominio de tu proveedor; si no, el build se detiene para que nadie termine pagando en un sitio ajeno.
3. Puedes poner hasta tres precios por plan: `monthly` (mensual), `yearly` (anual) y `once` (pago único). Con `perSeat: true`, el precio se muestra «por persona».

Ejemplo con Mercado Pago, Plus con precio mensual y anual, Equipos por persona y Enterprise con contacto:

```json
{
  "currency": "MXN",
  "provider": "mercadopago",
  "plans": {
    "plus": {
      "mode": "priced",
      "prices": [
        { "period": "monthly", "amount": 59, "checkoutUrl": "https://mpago.la/ejemplo-mensual" },
        { "period": "yearly", "amount": 590, "checkoutUrl": "https://mpago.la/ejemplo-anual" }
      ]
    },
    "teams": {
      "mode": "priced",
      "prices": [{ "period": "monthly", "amount": 89, "perSeat": true, "checkoutUrl": "https://mpago.la/ejemplo-equipos" }]
    },
    "enterprise": { "mode": "contactSales" }
  }
}
```

### Paso 4: Compilar y publicar

1. Ejecuta `pnpm --filter @tapkeypass/web build`. Si algo está mal, el mensaje indica el campo exacto (por ejemplo, `plans.plus.prices.0.checkoutUrl`).
2. Publica la carpeta generada como siempre.

### Paso 5: Activar el plan después de cobrar

No hay conexión automática con el proveedor (no hay webhooks). Cuando recibas un pago:

- **Equipos o Enterprise:** asigna el plan a la organización con la API de administración del relay:
  `curl -X PUT -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"plan":"teams"}' "https://<tu-relay>/v1/admin/orgs/<orgId>"`.
- **Relay dedicado** (por ejemplo, una empresa con su propio relay): fija el plan de todo el relay con `RELAY_DEFAULT_PLAN` en su `.env`.
- **Plus para una persona (Plus individual):** cada compra de Plus es una organización de una sola persona.
  1. Crea la organización con el plan y el fin del periodo pagado (milisegundos desde 1970; por ejemplo, dentro de un mes):
     `curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"name":"Plus · <referencia del pago>","plan":"plus","planExpiresAt":<fecha-fin-ms>}' "https://<tu-relay>/v1/admin/orgs"`.
  2. Crea su código de dueño: `curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"role":"owner","ttlHours":720}' "https://<tu-relay>/v1/admin/orgs/<orgId>/invites"`.
  3. Envía el código a quien pagó. En la app, en **Sincronía → Organización**, pega el código, escribe su nombre y toca **Unirme**. Después toca **Sumar mis dispositivos** para que su navegador también tenga Plus.
  4. Plus admite una sola persona: el relay no deja crear un segundo código mientras el primero esté vigente o ya usado.
  5. **Renovar:** mueve la fecha con `curl -X PUT ... -d '{"planExpiresAt":<nueva-fecha-ms>}' "https://<tu-relay>/v1/admin/orgs/<orgId>"`. Si no renuevas, al pasar la fecha rige el plan por defecto del relay; los datos de la persona no se tocan.

## 9-septendecies. Reportar un Fallo de Seguridad

Si encuentras un fallo de seguridad en TapKeyPass:

1. **No lo publiques** en un issue, una red social ni un foro.
2. Escribe a **ing.espinosareyes@gmail.com** con el asunto `[SEGURIDAD]` y un resumen corto.
3. Explica qué componente está afectado, qué puede hacer un atacante y cómo reproducirlo.
4. Recibirás respuesta en **48 a 72 horas**.

Todos los detalles (alcance, plazos y la protección legal para quien investiga de buena fe) están en [SECURITY.md](../SECURITY.md). El sitio publica la misma información en formato estándar en `/.well-known/security.txt`.

## 9-duodevicies. Verificar que una Versión de la Extensión Sale de este Código

Cualquiera puede comprobar que el paquete de la extensión publicado se generó con el código público, sin cambios ocultos. Hay dos comprobaciones: la **firma** (rápida, dice quién lo compiló y desde qué código) y la **recompilación** (completa, repite el proceso).

### Comprobación rápida: la firma del CI

Cada versión se firma en el flujo de publicación del repositorio, sin claves privadas que alguien pueda robar.

1. Descarga el ZIP de la versión del repositorio.
2. Con la herramienta `gh` de GitHub, ejecuta:
   `gh attestation verify tapkeypass-extension-chromium-1.0.0.zip --repo HeriEspinosa/TapKeyPass`
3. Si responde que la verificación fue correcta, el archivo lo produjo el flujo `release.yml` de ese repositorio a partir de la etiqueta indicada. Si falla, no lo instales y repórtalo (sección 9-septendecies).

### Publicar la versión (para quien mantiene el proyecto)

1. Una sola vez, crea en GitHub la variable del repositorio `TKP_RELAY_URL` con la URL pública del relay (`wss://…/ws`).
2. Crea la etiqueta: `git tag -a v1.0.0 -m "TapKeyPass 1.0.0"`, y súbela: `git push origin v1.0.0`.
3. El flujo **TapKeyPass Release** hace todo lo demás: comprueba que todo el proyecto es la versión 1.0.0, compila la extensión de tienda, pasa las pruebas, empaqueta dos veces, firma y publica la versión con los archivos.
4. Para probar el flujo sin publicar la versión definitiva, usa una etiqueta candidata, por ejemplo `v1.0.0-rc.1`: se publica como pre-versión.

### Paso 1: Preparar el mismo entorno

1. Instala Node.js 24 (la versión del CI) y pnpm 12.11.2.
2. Clona el repositorio y entra en la etiqueta de la versión que quieres verificar, por ejemplo `v1.0.0`.

### Paso 2: Compilar y empaquetar

```powershell
pnpm install --frozen-lockfile
$env:TKP_RELAY_URL="<URL del relay que indica la versión>"
pnpm build
pnpm --filter @tapkeypass/extension build:firefox
pnpm release:extension --release
```

### Paso 3: Comparar

1. Abre `release/extension/SHA256SUMS`. Tiene una línea por paquete: el SHA-256 y el nombre del ZIP.
2. Compáralo con el `SHA256SUMS` publicado en la versión del repositorio. Si los valores coinciden, el paquete publicado es idéntico, byte a byte, al que acabas de generar.
3. Si no coinciden, repórtalo como un fallo de seguridad (sección 9-septendecies).

Recuerda que las tiendas vuelven a firmar el paquete al publicarlo: lo que se compara es el ZIP adjunto a la versión, no el archivo instalado en tu navegador.

### Lista de materiales (SBOM)

Cada versión incluye un SBOM por aplicación en formato CycloneDX (`release/sbom/*.cdx.json`). Es la lista completa de dependencias de producción con su versión y su licencia. Lo generas tú con `pnpm release:sbom`, que además comprueba que todas las licencias son compatibles con la AGPL.

## 9-undevicies. Borrar tus Datos del Relay

TapKeyPass no tiene cuentas con correo ni contraseña: cada dispositivo se registra en el relay de forma anónima. Puedes borrar todo lo que el relay guarda de tu teléfono. Tu bóveda no se borra: sigue cifrada en el teléfono.

### Paso 1: Abrir la opción

1. Desbloquea la bóveda.
2. Ve a la pestaña **Sincronía** y baja hasta **Tus datos en el relay**.
3. Lee qué se borra y qué se conserva.

### Paso 2: Confirmar

1. Toca **Borrar mis datos del relay**.
2. En el diálogo, toca **Borrar**.
3. Verifica con tu huella o tu cara.

### Paso 3: Qué hace la app

1. Borra tu respaldo en línea. Si no hay conexión, se detiene aquí y no cambia nada.
2. Avisa a tus navegadores de confianza y a tus otros teléfonos, y los desvincula.
3. Pide a cada relay que usa tu teléfono que lo borre: lo separa de tu organización (si era tu último teléfono, sales de ella y de tu plan Plus), borra los mensajes cifrados pendientes, los tokens, el registro del teléfono y su cuenta anónima.
4. Muestra «Listo: el relay ya no guarda datos de este teléfono». Si algún relay no respondió, lo indica: vuelve a intentarlo con conexión.

### Sin el teléfono

La página **Borrar tus datos** del sitio (`/es/legal/deletion`) explica qué hacer si perdiste el teléfono: los mensajes caducan solos a los 14 días; con tus 24 palabras puedes recuperar la bóveda en un teléfono nuevo y borrar desde ahí; y quien administra tu organización puede quitarte.

## 10. Solución de Problemas Frecuentes (Troubleshooting)

| Síntoma | Causa probable | Solución |
| :--- | :--- | :--- |
| El código QR indica que expiró | Pasaron más de 90 segundos desde su creación. | Pulsa **Regenerar código QR** en la extensión y vuelve a escanearlo. |
| El móvil no conecta al relay local | `127.0.0.1` apunta al propio teléfono, no a tu computadora. | Usa la IP LAN de tu computadora (ejemplo `ws://192.168.1.25:8787/ws`) y asegúrate de permitir el puerto `8787` en el firewall local. |
| No se detectaron campos en la pestaña | Estás en una página interna del navegador (`chrome://...`) o el formulario aún no se ha renderizado. | Navega a una página `https://` o `http://` con un formulario visible y vuelve a pulsar **Detectar y resaltar campos**. |
| La extensión bloqueó el autocompletado | El dominio de la credencial no coincide con la pestaña abierta. | Verifica la URL real en la barra del navegador para descartar phishing antes de autorizar cualquier excepción. |
| La extensión dice «Esperando a … abre TapKeyPass en el teléfono» | El teléfono no está abierto o la bóveda sigue bloqueada. | Abre TapKeyPass en el teléfono y desbloquéalo; la reconexión es automática. |
| Los códigos de seguridad no coinciden | Alguien pudo interponerse en la conexión, o se escaneó un QR de otro navegador. | Toca «No coinciden», cierra la extensión y vuelve a generar el QR en una red de confianza. |
| «Tu teléfono no tiene bloqueo de pantalla» | El sistema no tiene PIN, patrón ni biometría. | Configura un bloqueo de pantalla en los ajustes del teléfono y vuelve a desbloquear TapKeyPass. |
| El navegador pide QR otra vez | Revocaste el vínculo o se borraron los datos de la extensión. | Es el comportamiento seguro: vuelve a vincular con el QR y confirma el código. |
| «No se pudo actualizar la bóveda al nuevo formato» | La conversión al formato con espacios no pasó la verificación (por ejemplo, poco espacio en el teléfono). | Tus datos siguen intactos. Libera espacio y vuelve a desbloquear; la conversión se repite sola. |
| «La bóveda guardada fue alterada y no se abrió» | El archivo cifrado de la bóveda fue modificado fuera de TapKeyPass. | No se abre a propósito. Restaura tu último respaldo `.tkpv`. |
| «El espacio todavía tiene elementos» | Intentaste borrar un espacio que no está vacío. | Mueve o elimina sus elementos y vuelve a intentarlo. |
| «No se pudo consultar el servicio de filtraciones» | Sin conexión a internet o el servicio no respondió. | Revisa tu conexión y toca «Comprobar ahora» de nuevo; lo ya revisado quedó guardado. |
| «El código no es válido» | Falta una palabra, hay una fuera de la lista o están en otro orden. | Revisa tu papel palabra por palabra; deben ser 24 y en orden. |
| «No hay ninguna copia para ese código en este relay» | La recuperación estaba desactivada, el código es otro o el teléfono apunta a otro relay. | Comprueba que la app use el mismo relay que el teléfono anterior. Si no activaste la recuperación, usa un respaldo `.tkpv`. |
| «No se pudo contactar el buzón del relay» | Sin conexión o la dirección del relay es incorrecta. | Revisa la red y la dirección del relay; vuelve a intentarlo. |
| «Desvinculaste …, pero no se pudo avisar al navegador» | El relay no estaba disponible al revocar. | Desvincula también desde la extensión, en la vista del dispositivo vinculado. |
| «No se pudieron activar los avisos» | Se negó el permiso de notificaciones o la app no tiene configuración de avisos. | Concede el permiso en los ajustes del teléfono y vuelve a activar el interruptor. |
| «Ese código no sirve» | El QR caducó, es de otro relay o el relay no reconoce ese teléfono. | Genera un código nuevo y comprueba que los dos teléfonos usan el mismo relay. |
| El teléfono nuevo se queda en «Esperando a que … apruebe» | El otro teléfono cerró la pantalla del QR o no tiene conexión. | Vuelve a abrir **Vincular otro teléfono** en el teléfono con la bóveda y escanea el código nuevo. |
| «Solo puedes ver este espacio» | Te compartieron el espacio como lector. | Pide al dueño que te invite como editor. |
| «No se puede compartir» | Es tu espacio personal, no eres su dueño o esa persona ya es miembro. | Crea un espacio para el cliente o el equipo y compártelo. |
| La invitación aceptada no llega | El dueño todavía no abrió la app. | Espera a que el dueño abra TapKeyPass; el espacio llega solo. |
| No aparece el aviso para guardar un acceso | TapKeyPass no estaba activo en esa página, el sitio no es `https://`, el formulario está dentro de un marco o la contraseña la escribió TapKeyPass. | Prepara la pestaña antes de enviar el formulario o activa **TapKeyPass en este sitio** en el Popup. |
| «La oferta de guardado caducó» | Pasaron más de dos minutos sin confirmar, o el navegador suspendió la extensión. | Vuelve a iniciar sesión en el sitio y guarda de nuevo. |
| El código 2FA no se escribió | La pestaña no es del sitio de esa cuenta, o la página no tiene un campo de código reconocible. | Revisa la dirección de la página. Si es la correcta, copia el código desde el teléfono. |
| No aparece **Crear cuenta** en el teléfono | La pestaña preparada no es un formulario de registro (falta la confirmación de contraseña o el texto de registro). | Usa **Nuevo** en la bóveda con **Generar** y copia la contraseña, o envíala con **Enviar al navegador**. |
| El teléfono no recibe la petición de llave de acceso | El ajuste **Llaves de acceso con el teléfono** está apagado, el sitio no está activado, la página no se recargó tras activarlo o el teléfono no está conectado. | Activa ambos interruptores, recarga la página y abre TapKeyPass en el teléfono. |
| «Se bloqueó una llave para …: no corresponde a la página abierta» | El sitio pidió una llave para un dominio que no es el suyo. | Es una protección: revisa la dirección de la página. No hay forma de forzarlo. |
| La llave aparece en la bóveda, pero el sitio no la reconoce | La página canceló la operación antes de que confirmaras en el teléfono. | Borra esa llave en el teléfono y vuelve a crearla. |
| El interruptor **TapKeyPass en este sitio** no se puede activar | El sitio no es `https://` o negaste el permiso. | Solo se admiten sitios HTTPS; vuelve a activarlo y acepta el permiso del navegador. |
| El sitio público muestra «Estás sin conexión» | No hay red y esa página no estaba guardada en tu navegador. | Recupera la conexión y vuelve a abrirla; las páginas que ya visitaste sí funcionan sin red. |
| En el sitio no aparece el enlace de contacto | La variable `NEXT_PUBLIC_CONTACT_EMAIL` está vacía. | Defínela en `apps/web/.env.local` (ver `.env.example`) y vuelve a compilar el sitio. El enlace al código fuente aparece siempre (licencia AGPL); en una versión modificada, apúntalo a tu repositorio con `NEXT_PUBLIC_SOURCE_URL`. |
| El build del sitio falla con un error de URL | `NEXT_PUBLIC_SITE_URL` no es una URL `http`/`https` válida, o `NEXT_PUBLIC_SOURCE_URL` no usa `https`. | Corrige el valor en `apps/web/.env.local`; el build se detiene a propósito para no publicar metadatos incorrectos. |
| «Tu organización debe aprobar este dispositivo» | El relay de tu empresa exige aprobación y aún no te han aprobado. | Pide a tu administrador que lo apruebe y vuelve a intentarlo. |
| «La política de tu organización no permite esta acción ahora» | Estás fuera del horario, en una red no autorizada o el relay llegó a su máximo de dispositivos. | Conéctate desde la red de la empresa o dentro del horario. Revocar un dispositivo y recuperar la bóveda funcionan siempre. |
| «Tu plan no incluye esta función en este relay» | El relay ofrece un plan que no incluye esa función (por ejemplo, sincronía entre teléfonos en el plan Gratis). | Consulta los planes en el sitio o usa un relay con el plan adecuado. |
| El relay no arranca después de cambiar el `.env` | Una variable `RELAY_POLICY_*` o `RELAY_ADMIN_TOKEN_SHA256` tiene un formato inválido. | Lee el registro del contenedor (`docker compose logs relay-server`), corrige el valor que indica y vuelve a arrancar. |
| La API de administración responde 404 | `RELAY_ADMIN_TOKEN_SHA256` está vacía. | Define la huella del token (Paso 2 de la sección de políticas) y reinicia el relay. |
| «El código no es válido, ya se usó o caducó» | El código de invitación sirve una sola vez y dura 72 horas. | Pide a quien administra la organización un código nuevo. |
| «Tu rol no permite esta acción en la organización» | Tu rol no puede invitar con ese rol, gestionar a esa persona o compartir espacios (lector). | Pide a un dueño o administrador que lo haga, o que cambie tu rol. |
| «Este dispositivo ya pertenece a una organización» | Este teléfono o navegador ya está unido a una organización en este relay. | Sal primero de la organización actual desde el teléfono. |
| El navegador no se suma a la organización | El navegador usa otro relay, no está conectado al teléfono o alcanzaste el límite de dispositivos de tu plan. | Conecta el navegador al teléfono en el mismo relay y toca **Sumar mis dispositivos**. Si el plan es Gratis, cabe un solo navegador. |
| No puedo salir de la organización | Eres su único dueño. | Nombra a otra persona como dueña desde **Administrar** y vuelve a intentarlo. |
| Consola: «Esa cuenta no tiene acceso a la consola de ninguna organización» | Tu correo no está verificado en el proveedor, o ni tu correo ni tus grupos figuran en las concesiones. | Pide al operador que te añada (Paso 3 de la sección 9-quindecies). Con Entra ID, usa concesiones por grupo. |
| Consola: «El proveedor de identidad o el relay no responden ahora» | La consola no alcanza el emisor OIDC o el relay, o el emisor configurado en el relay no coincide con el de la consola. | Revisa `CONSOLE_OIDC_ISSUER`, `CONSOLE_RELAY_URL` y el `issuer` de `/v1/admin/orgs/<orgId>/sso`: deben ser exactamente iguales. |
| Consola: «No se pudo completar el inicio de sesión» | La URL de retorno no coincide con la registrada, o pasaron más de 10 minutos en el proveedor. | Registra `<CONSOLE_PUBLIC_URL>/api/auth/callback` tal cual y vuelve a intentarlo. |
| Consola: no aparece el formulario de invitación | Tu rol de consola es `auditor` (solo lectura). | Pide al operador una concesión con rol `admin`. |
| El build del sitio falla en `pricing.json` | Un campo no cumple las reglas: moneda que no es de tres letras, periodo repetido, importe con más de dos decimales, o un enlace de pago sin `https` o de un dominio que no es del proveedor elegido. | Corrige el campo que indica el mensaje (sección 9-sexdecies) y vuelve a compilar. |
| `pnpm release:extension --check` dice «El empaquetado NO es reproducible» | La compilación de la extensión es más vieja que el código, o cambió la versión de Node o de las dependencias. | Vuelve a ejecutar `pnpm build` y el build de Firefox antes de empaquetar, con la misma versión de Node que el CI. |
| `pnpm build`: «TKP_RELAY_URL no sirve para una versión de tienda» | La URL no es `wss://`, apunta a `localhost`, a una red privada o lleva credenciales. | Usa la URL pública del relay con TLS, por ejemplo `wss://relay.tudominio.com/ws`. Para desarrollo, no definas la variable. |
| `pnpm release:extension --release`: «no es de tienda» | La extensión se compiló sin `TKP_RELAY_URL` (perfil de desarrollo, con permisos hacia `localhost`). | Define `TKP_RELAY_URL` y vuelve a ejecutar `pnpm build` y el build de Firefox. |
| EAS: «EXPO_PUBLIC_RELAY_URL no sirve para la versión de tienda» | El perfil `production` de `eas.json` no tiene un relay público con TLS. | Corrige `EXPO_PUBLIC_RELAY_URL` en `apps/mobile/eas.json`. |
| El flujo de publicación falla en «La etiqueta corresponde a la versión» | La etiqueta no es `v1.0.0` (ni `v1.0.0-rc.N`), o alguna pieza declara otra versión. | Ejecuta `pnpm release:version` para ver cuál difiere, corrígela y crea de nuevo la etiqueta. |
| «Borrar mis datos del relay» dice que un relay no respondió | Sin conexión, o el teléfono está pendiente de aprobación en ese relay. | Vuelve a intentarlo con conexión. Si sigue pendiente de aprobación, pide al operador que lo borre. |
| No puedo crear otro código en una organización Plus | Plus admite una sola persona y ya hay un código vigente o una persona unida. | Revoca el código vigente, o cambia el plan a Equipos si son varias personas. |
| Consola o teléfono: «La cadena no coincide con tu punto de control» o alerta roja de auditoría | El relay reescribió o recortó la historia de la auditoría. | Conserva el archivo o el teléfono como prueba, avisa a quien opera el relay y revisa sus accesos a la base de datos. |

---

**Documentado por Ing. Heri Espinosa.**
